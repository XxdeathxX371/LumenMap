package com.lumenmap.studio

import android.Manifest
import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioPlaybackCaptureConfiguration
import android.media.AudioRecord
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

/**
 * Foreground service that captures Android 10+ internal playback audio
 * (Spotify, YouTube, media players that allow playback capture) using
 * AudioPlaybackCaptureConfiguration and streams 64-bin FFT frames back
 * to the WebView at ~30 Hz without using the microphone.
 */
class AudioLoopbackService : Service() {

    private var mediaProjection: MediaProjection? = null
    private var audioRecord: AudioRecord? = null
    private var captureThread: Thread? = null
    @Volatile
    private var running = false
    private val mainHandler = Handler(Looper.getMainLooper())

    private val projectionCallback = object : MediaProjection.Callback() {
        override fun onStop() {
            stopCaptureInternal("Playback capture stopped")
            stopSelf()
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopCaptureInternal(null)
                stopSelf()
                return START_NOT_STICKY
            }
            ACTION_START -> {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
                    emitState(false, "Internal audio capture requires Android 10 or newer.")
                    stopSelf()
                    return START_NOT_STICKY
                }
                startForegroundSafe()
                val resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, 0)
                val resultData: Intent? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    intent.getParcelableExtra(EXTRA_RESULT_DATA, Intent::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    intent.getParcelableExtra(EXTRA_RESULT_DATA)
                }
                if (resultCode == 0 || resultData == null) {
                    emitState(false, "System audio permission was cancelled.")
                    stopSelf()
                    return START_NOT_STICKY
                }
                startCapture(resultCode, resultData)
                return START_NOT_STICKY
            }
            else -> return START_NOT_STICKY
        }
    }

    override fun onDestroy() {
        stopCaptureInternal(null)
        super.onDestroy()
    }

    private fun startForegroundSafe() {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "LumenMap System Audio",
                NotificationManager.IMPORTANCE_LOW
            )
            nm.createNotificationChannel(channel)
        }
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }
        val notification = builder
            .setContentTitle("LumenMap System Audio")
            .setContentText("Syncing live audio from apps to your visuals")
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setOngoing(true)
            .build()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    @SuppressLint("MissingPermission")
    private fun startCapture(resultCode: Int, data: Intent) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return
        stopCaptureInternal(null)

        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            emitState(false, "Audio permission is required for system audio loopback.")
            stopSelf()
            return
        }

        try {
            val mpm = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
            val projection = mpm.getMediaProjection(resultCode, data)
            if (projection == null) {
                emitState(false, "Could not start system audio capture.")
                stopSelf()
                return
            }
            projection.registerCallback(projectionCallback, mainHandler)
            mediaProjection = projection

            val captureConfig = AudioPlaybackCaptureConfiguration.Builder(projection)
                .addMatchingUsage(AudioAttributes.USAGE_MEDIA)
                .addMatchingUsage(AudioAttributes.USAGE_GAME)
                .addMatchingUsage(AudioAttributes.USAGE_UNKNOWN)
                .build()

            val sampleRate = 44100
            val format = AudioFormat.Builder()
                .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .setSampleRate(sampleRate)
                .setChannelMask(AudioFormat.CHANNEL_IN_MONO)
                .build()

            val minBuf = AudioRecord.getMinBufferSize(
                sampleRate,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT
            ).coerceAtLeast(2048)

            val record = AudioRecord.Builder()
                .setAudioFormat(format)
                .setBufferSizeInBytes(max(minBuf, FFT_SIZE * 4))
                .setAudioPlaybackCaptureConfig(captureConfig)
                .build()

            if (record.state != AudioRecord.STATE_INITIALIZED) {
                record.release()
                projection.stop()
                emitState(false, "Audio recorder could not initialize on this device.")
                stopSelf()
                return
            }

            audioRecord = record
            running = true
            record.startRecording()
            emitState(true, null)

            captureThread = Thread({ runCaptureLoop(record) }, "LumenMap-AudioLoopback").apply {
                isDaemon = true
                start()
            }
        } catch (ex: Exception) {
            stopCaptureInternal(ex.message ?: "System audio capture failed.")
            stopSelf()
        }
    }

    private fun runCaptureLoop(record: AudioRecord) {
        val pcm = ShortArray(FFT_SIZE)
        val re = DoubleArray(FFT_SIZE)
        val im = DoubleArray(FFT_SIZE)
        val window = DoubleArray(FFT_SIZE) { i ->
            0.5 * (1.0 - cos(2.0 * PI * i / (FFT_SIZE - 1)))
        }
        val freqBins = DoubleArray(FFT_SIZE / 2)
        val smoothSpec = DoubleArray(AUDIO_BINS)
        val smoothWave = DoubleArray(AUDIO_BINS) { 128.0 }
        var bassBaseline = 0.0
        var lastBeatAt = 0L
        var lastEmitAt = 0L
        var prevBass = 0.0
        var prevMid = 0.0
        var prevTreble = 0.0
        var prevEnergy = 0.0

        while (running) {
            val read = try {
                record.read(pcm, 0, FFT_SIZE)
            } catch (_: Exception) {
                break
            }
            if (read <= 0) continue

            val now = System.currentTimeMillis()
            if (now - lastEmitAt < 30L) continue
            lastEmitAt = now

            for (i in 0 until FFT_SIZE) {
                val sample = if (i < read) pcm[i] / 32768.0 else 0.0
                re[i] = sample * window[i]
                im[i] = 0.0
            }

            fft(re, im)

            val half = FFT_SIZE / 2
            for (i in 0 until half) {
                val mag = sqrt(re[i] * re[i] + im[i] * im[i]) / (FFT_SIZE * 0.25)
                freqBins[i] = min(1.0, mag.coerceAtLeast(0.0).pow(0.62))
            }

            val bassEnd = max(4, (half * 0.1).toInt())
            val midEnd = max(bassEnd + 4, (half * 0.45).toInt())
            var bassSum = 0.0
            var midSum = 0.0
            var trebleSum = 0.0
            for (i in 0 until bassEnd) bassSum += freqBins[i]
            for (i in bassEnd until midEnd) midSum += freqBins[i]
            for (i in midEnd until half) trebleSum += freqBins[i]

            val bass = bassSum / bassEnd
            val mid = midSum / (midEnd - bassEnd)
            val treble = trebleSum / max(1, half - midEnd)
            val energy = min(1.0, bass * 0.55 + mid * 0.3 + treble * 0.15)

            val specArr = JSONArray()
            val maxBin = max(2, (half * 0.78).toInt())
            for (i in 0 until AUDIO_BINS) {
                val t0 = i.toDouble() / AUDIO_BINS
                val t1 = (i + 1).toDouble() / AUDIO_BINS
                val idx0 = min(maxBin - 1, (t0.pow(1.65) * maxBin).toInt())
                val idx1 = min(maxBin, max(idx0 + 1, Math.ceil(t1.pow(1.65) * maxBin).toInt()))
                var peak = 0.0
                for (j in idx0 until idx1) {
                    if (freqBins[j] > peak) peak = freqBins[j]
                }
                val boosted = min(255.0, peak * 255.0 * (0.95 + t0 * 0.52))
                val alpha = if (boosted > smoothSpec[i]) 0.68 else 0.24
                smoothSpec[i] = smoothSpec[i] + (boosted - smoothSpec[i]) * alpha
                specArr.put(smoothSpec[i].roundToInt().coerceIn(0, 255))
            }

            val waveArr = JSONArray()
            for (i in 0 until AUDIO_BINS) {
                val srcIdx = min(max(0, read - 1), (i.toDouble() / AUDIO_BINS * max(1, read)).toInt())
                val wSample = (pcm[srcIdx] / 32768.0) * 127.0 + 128.0
                smoothWave[i] = smoothWave[i] * 0.35 + wSample * 0.65
                waveArr.put(smoothWave[i].roundToInt().coerceIn(0, 255))
            }

            bassBaseline = bassBaseline * 0.92 + bass * 0.08
            val beatHit = bass > 0.22 && bass > bassBaseline * 1.28 && (now - lastBeatAt) > 160L
            if (beatHit) lastBeatAt = now

            prevBass = prevBass * 0.55 + bass * 0.45
            prevMid = prevMid * 0.6 + mid * 0.4
            prevTreble = prevTreble * 0.6 + treble * 0.4
            prevEnergy = prevEnergy * 0.55 + energy * 0.45

            val payload = JSONObject()
                .put("bass", prevBass)
                .put("mid", prevMid)
                .put("treble", prevTreble)
                .put("energy", prevEnergy)
                .put("beat", beatHit || (now - lastBeatAt) < 90L)
                .put("isActive", true)
                .put("spectrum", specArr)
                .put("waveform", waveArr)
                .toString()

            onAudioFrame?.invoke(payload)
        }
    }

    private fun fft(re: DoubleArray, im: DoubleArray) {
        val n = re.size
        var j = 0
        for (i in 1 until n) {
            var bit = n shr 1
            while (j and bit != 0) {
                j = j xor bit
                bit = bit shr 1
            }
            j = j xor bit
            if (i < j) {
                val tr = re[i]; re[i] = re[j]; re[j] = tr
                val ti = im[i]; im[i] = im[j]; im[j] = ti
            }
        }
        var len = 2
        while (len <= n) {
            val ang = -2.0 * PI / len
            val wLenRe = cos(ang)
            val wLenIm = sin(ang)
            var i = 0
            while (i < n) {
                var wRe = 1.0
                var wIm = 0.0
                for (k in 0 until len / 2) {
                    val uRe = re[i + k]
                    val uIm = im[i + k]
                    val vRe = re[i + k + len / 2] * wRe - im[i + k + len / 2] * wIm
                    val vIm = re[i + k + len / 2] * wIm + im[i + k + len / 2] * wRe
                    re[i + k] = uRe + vRe
                    im[i + k] = uIm + vIm
                    re[i + k + len / 2] = uRe - vRe
                    im[i + k + len / 2] = uIm - vIm
                    val nextRe = wRe * wLenRe - wIm * wLenIm
                    wIm = wRe * wLenIm + wIm * wLenRe
                    wRe = nextRe
                }
                i += len
            }
            len = len shl 1
        }
    }

    private fun stopCaptureInternal(error: String?) {
        val wasRunning = running
        running = false
        captureThread?.interrupt()
        captureThread = null
        audioRecord?.let { rec ->
            try {
                if (rec.recordingState == AudioRecord.RECORDSTATE_RECORDING) {
                    rec.stop()
                }
            } catch (_: Exception) {
                // ignore
            }
            try {
                rec.release()
            } catch (_: Exception) {
                // ignore
            }
        }
        audioRecord = null
        mediaProjection?.let { proj ->
            try {
                proj.unregisterCallback(projectionCallback)
                proj.stop()
            } catch (_: Exception) {
                // ignore
            }
        }
        mediaProjection = null
        if (wasRunning || error != null) {
            emitState(false, error)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
    }

    private fun emitState(active: Boolean, error: String?) {
        onStateChanged?.invoke(active, error)
    }

    companion object {
        const val ACTION_START = "com.lumenmap.studio.action.START_LOOPBACK"
        const val ACTION_STOP = "com.lumenmap.studio.action.STOP_LOOPBACK"
        const val EXTRA_RESULT_CODE = "result_code"
        const val EXTRA_RESULT_DATA = "result_data"
        private const val CHANNEL_ID = "lumenmap_audio_loopback"
        private const val NOTIFICATION_ID = 4201
        private const val FFT_SIZE = 512
        private const val AUDIO_BINS = 64

        @Volatile
        var onAudioFrame: ((String) -> Unit)? = null

        @Volatile
        var onStateChanged: ((Boolean, String?) -> Unit)? = null
    }
}
