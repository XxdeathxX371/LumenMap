const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('LumenMapDesktopBridge', {
  isDesktopApp: true,
  sendProjectorState: (json) => {
    if (typeof json === 'string') {
      ipcRenderer.send('lumenmap:send-projector-state', json);
    }
  },
  sendAudioFrame: (json) => {
    if (typeof json === 'string') {
      ipcRenderer.send('lumenmap:send-audio-frame', json);
    }
  },
  getExternalDisplayInfo: () => {
    return ipcRenderer.sendSync('lumenmap:get-external-display-info');
  },
  getAllDisplays: () => {
    return ipcRenderer.sendSync('lumenmap:get-all-displays');
  },
  openProjectorOnDisplay: (displayId) => {
    if (typeof displayId !== 'number') return false;
    return Boolean(ipcRenderer.sendSync('lumenmap:open-projector-on-display', displayId));
  },
  dismissProjector: () => {
    ipcRenderer.send('lumenmap:dismiss-projector');
  },
  startWirelessScan: () => {
    ipcRenderer.send('lumenmap:start-wireless-scan');
  },
  stopWirelessScan: () => {
    ipcRenderer.send('lumenmap:stop-wireless-scan');
  },
  openWirelessDisplaySettings: () => {
    ipcRenderer.send('lumenmap:open-wireless-settings');
  },
  setKeepScreenOn: (enabled) => {
    ipcRenderer.send('lumenmap:set-keep-screen-on', Boolean(enabled));
  },
  hasSystemAudioLoopback: true,
});

ipcRenderer.on('lumenmap:externalDisplayChanged', (_event, info) => {
  try {
    window.__LUMENMAP_NATIVE_DISPLAY__ = info;
    window.dispatchEvent(
      new CustomEvent('lumenmap:externalDisplayChanged', { detail: info }),
    );
  } catch {
    // ignore
  }
});

ipcRenderer.on('lumenmap:nativeState', (_event, stateJson) => {
  try {
    window.__LUMENMAP_LAST_NATIVE_STATE__ = stateJson;
    window.dispatchEvent(
      new CustomEvent('lumenmap:nativeState', { detail: stateJson }),
    );
  } catch {
    // ignore
  }
});

ipcRenderer.on('lumenmap:nativeAudioFrame', (_event, audioJson) => {
  try {
    window.dispatchEvent(
      new CustomEvent('lumenmap:nativeAudioFrame', { detail: audioJson }),
    );
  } catch {
    // ignore
  }
});

ipcRenderer.on('lumenmap:nativeScanResults', (_event, devices) => {
  try {
    window.dispatchEvent(
      new CustomEvent('lumenmap:nativeScanResults', { detail: devices }),
    );
  } catch {
    // ignore
  }
});

ipcRenderer.on('lumenmap:nativeScanState', (_event, state) => {
  try {
    window.dispatchEvent(
      new CustomEvent('lumenmap:nativeScanState', { detail: state }),
    );
  } catch {
    // ignore
  }
});
