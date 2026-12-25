import { useEffect, useState } from 'react';
import { MidiBinding } from '../types/studio';

interface UseMidiOptions {
  bindings: MidiBinding[];
  onTrigger: (binding: MidiBinding) => void;
}

export function useMidi({ bindings, onTrigger }: UseMidiOptions) {
  const [supported, setSupported] = useState(false);
  const [connectedCount, setConnectedCount] = useState(0);
  const [lastNote, setLastNote] = useState<number | null>(null);

  useEffect(() => {
    if (typeof navigator.requestMIDIAccess !== 'function') {
      setSupported(false);
      return;
    }

    let cancelled = false;
    let accessRef: MIDIAccess | null = null;

    navigator
      .requestMIDIAccess()
      .then((access) => {
        if (cancelled) return;
        accessRef = access;
        setSupported(true);

        const attach = () => {
          setConnectedCount(access.inputs.size);
          access.inputs.forEach((input) => {
            input.onmidimessage = (ev: MIDIMessageEvent) => {
              const data = ev.data;
              if (!data || data.length < 3) return;
              const status = data[0];
              const note = data[1];
              const velocity = data[2];
              const isNoteOn = (status & 0xf0) === 0x90 && velocity > 0;
              if (!isNoteOn) return;
              setLastNote(note);
              const match = bindings.find((b) => b.midiNote === note);
              if (match) onTrigger(match);
            };
          });
        };

        attach();
        access.onstatechange = attach;
      })
      .catch(() => {
        if (!cancelled) setSupported(false);
      });

    return () => {
      cancelled = true;
      if (accessRef) {
        accessRef.onstatechange = null;
        accessRef.inputs.forEach((input) => {
          input.onmidimessage = null;
        });
      }
    };
  }, [bindings, onTrigger]);

  return { supported, connectedCount, lastNote };
}
