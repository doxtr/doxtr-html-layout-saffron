(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.DoxtrKitchenTimers = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : window, function () {
  "use strict";

  const STORAGE_KEY = "doxtr:saffron:timers:v1";
  const SOUND_STORAGE_KEY = "doxtr:saffron:sound:v1";
  const CHANNEL_NAME = "doxtr-saffron-timers";
  const ALARM_TONES = {
    alarm: "Kitchen Alarm",
    bell: "Kitchen Bell",
    chime: "Gentle Chime",
  };
  const ALARM_INTERVAL_MS = 1500;
  const MAX_ALARM_CYCLES = 40;
  const STALE_CATCHUP_MS = 60000;
  const DEFAULT_SOUND_SETTINGS = { enabled: true, tone: "alarm" };

  function isValidTone(tone) {
    return typeof tone === "string" && Object.prototype.hasOwnProperty.call(ALARM_TONES, tone);
  }

  function loadSoundSettings(storage) {
    const st = safeStorage(storage);
    if (!st) return Object.assign({}, DEFAULT_SOUND_SETTINGS);
    try {
      const raw = st.getItem(SOUND_STORAGE_KEY);
      if (!raw) return Object.assign({}, DEFAULT_SOUND_SETTINGS);
      const parsed = JSON.parse(raw);
      return {
        enabled: !parsed || parsed.enabled !== false,
        tone: parsed && isValidTone(parsed.tone) ? parsed.tone : DEFAULT_SOUND_SETTINGS.tone,
      };
    } catch (_) {
      return Object.assign({}, DEFAULT_SOUND_SETTINGS);
    }
  }

  function saveSoundSettings(settings, storage) {
    const normalized = {
      enabled: !settings || settings.enabled !== false,
      tone: settings && isValidTone(settings.tone) ? settings.tone : DEFAULT_SOUND_SETTINGS.tone,
    };
    const st = safeStorage(storage);
    if (st) {
      try {
        st.setItem(SOUND_STORAGE_KEY, JSON.stringify(normalized));
      } catch (_) {}
    }
    return normalized;
  }

  function hasRingingTimers(timers) {
    return Boolean((timers || []).some((t) => t && t.state === "finished" && !t.silenced));
  }

  function bytesToBase64(bytes) {
    if (typeof btoa === "function") {
      let binary = "";
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
      }
      return btoa(binary);
    }
    if (typeof Buffer !== "undefined") {
      return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("base64");
    }
    return "";
  }

  function buildAlarmWavDataUri(tone) {
    const selected = isValidTone(tone) ? tone : DEFAULT_SOUND_SETTINGS.tone;
    const sampleRate = 22050;
    const durationSec = selected === "bell" ? 0.95 : selected === "chime" ? 0.85 : 0.82;
    const numSamples = Math.floor(sampleRate * durationSec);
    const dataBytes = numSamples * 2;
    const buffer = new ArrayBuffer(44 + dataBytes);
    const view = new DataView(buffer);

    function writeAscii(offset, str) {
      for (let i = 0; i < str.length; i += 1) {
        view.setUint8(offset + i, str.charCodeAt(i));
      }
    }

    writeAscii(0, "RIFF");
    view.setUint32(4, 36 + dataBytes, true);
    writeAscii(8, "WAVE");
    writeAscii(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeAscii(36, "data");
    view.setUint32(40, dataBytes, true);

    const twoPi = Math.PI * 2;
    for (let i = 0; i < numSamples; i += 1) {
      const t = i / sampleRate;
      let sample = 0;
      if (selected === "alarm") {
        const pulseStarts = [0, 0.165, 0.33, 0.495];
        for (let p = 0; p < pulseStarts.length; p += 1) {
          const lt = t - pulseStarts[p];
          if (lt >= 0 && lt <= 0.095) {
            const fadeIn = Math.min(1, lt / 0.005);
            const fadeOut = Math.min(1, (0.095 - lt) / 0.008);
            const env = fadeIn * fadeOut;
            const wave =
              0.55 * Math.sin(twoPi * 880 * lt) +
              0.28 * Math.sin(twoPi * 1760 * lt) +
              0.17 * Math.sin(twoPi * 2640 * lt);
            sample += wave * env * 0.48;
          }
        }
      } else if (selected === "bell") {
        const strikeStarts = [0, 0.42];
        for (let s = 0; s < strikeStarts.length; s += 1) {
          const lt = t - strikeStarts[s];
          if (lt >= 0) {
            const fadeIn = Math.min(1, lt / 0.003);
            const env = fadeIn * Math.exp(-5.5 * lt);
            const wave =
              0.55 * Math.sin(twoPi * 1046.5 * lt) +
              0.28 * Math.sin(twoPi * 2093 * lt) +
              0.17 * Math.sin(twoPi * 3136 * lt);
            sample += wave * env * 0.46;
          }
        }
      } else {
        const notes = [
          { start: 0, freq: 659.25 },
          { start: 0.16, freq: 880 },
          { start: 0.32, freq: 1046.5 },
        ];
        for (let n = 0; n < notes.length; n += 1) {
          const lt = t - notes[n].start;
          if (lt >= 0 && lt <= 0.38) {
            const fadeIn = Math.min(1, lt / 0.008);
            const fadeOut = Math.min(1, (0.38 - lt) / 0.02);
            const env = fadeIn * fadeOut * Math.exp(-7 * lt);
            const wave =
              0.8 * Math.sin(twoPi * notes[n].freq * lt) +
              0.2 * Math.sin(twoPi * notes[n].freq * 2 * lt);
            sample += wave * env * 0.42;
          }
        }
      }
      const clamped = Math.max(-1, Math.min(1, sample));
      view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
    }

    return "data:audio/wav;base64," + bytesToBase64(new Uint8Array(buffer));
  }

  function formatClock(totalSeconds) {
    const s = Math.max(0, Math.round(totalSeconds));
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    const pad = (n) => (n < 10 ? "0" + n : String(n));
    if (hrs > 0) return hrs + ":" + pad(mins) + ":" + pad(secs);
    return pad(mins) + ":" + pad(secs);
  }

  function formatAgo(ms) {
    const secs = Math.max(0, Math.round(ms / 1000));
    if (secs < 60) return secs + "s ago";
    const mins = Math.round(secs / 60);
    if (mins < 60) return mins + " min ago";
    const hrs = Math.round(mins / 60);
    return hrs + " h ago";
  }

  function safeStorage(storage) {
    if (storage) return storage;
    try {
      return typeof localStorage !== "undefined" ? localStorage : null;
    } catch (_) {
      return null;
    }
  }

  function loadTimers(storage) {
    const st = safeStorage(storage);
    if (!st) return [];
    try {
      const raw = st.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveTimers(timers, storage) {
    const st = safeStorage(storage);
    if (!st) return;
    try {
      st.setItem(STORAGE_KEY, JSON.stringify(timers));
    } catch (_) {}
  }

  function reconcileTimers(timers, nowMs) {
    const now = typeof nowMs === "number" ? nowMs : Date.now();
    const newlyFinished = [];
    const next = (timers || []).map((t) => {
      const copy = Object.assign({}, t);
      if (copy.state === "running" && typeof copy.endAtMs === "number") {
        const rem = Math.ceil((copy.endAtMs - now) / 1000);
        if (rem <= 0) {
          copy.state = "finished";
          copy.remainingSeconds = 0;
          if (!copy.finishedAtMs) copy.finishedAtMs = copy.endAtMs;
          if (copy.silenced !== true) copy.silenced = false;
          if (!copy.notified) newlyFinished.push(copy);
        } else {
          copy.remainingSeconds = rem;
        }
      }
      return copy;
    });
    return { timers: next, newlyFinished };
  }

  function upsertTimer(timers, incoming, nowMs) {
    const now = typeof nowMs === "number" ? nowMs : Date.now();
    const list = (timers || []).slice();
    const idx = list.findIndex((t) => t.id === incoming.id);
    const total = Math.max(1, parseInt(incoming.totalSeconds || "60", 10));
    const entry = Object.assign(
      {
        id: incoming.id,
        recipeId: incoming.recipeId || "custom",
        recipeTitle: incoming.recipeTitle || "Kitchen Timer",
        label: incoming.label || formatClock(total),
        recipeUrl: incoming.recipeUrl || "",
        totalSeconds: total,
        remainingSeconds: total,
        endAtMs: now + total * 1000,
        state: "running",
        notified: false,
        silenced: false,
        finishedAtMs: null,
        createdAtMs: now,
      },
      incoming
    );
    if (idx >= 0) {
      list[idx] = entry;
    } else {
      list.push(entry);
    }
    return list;
  }

  function icsEscape(str) {
    return String(str || "")
      .replace(/\\/g, "\\\\")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,")
      .replace(/\r?\n/g, "\\n");
  }

  function formatIcsUtc(ms) {
    const d = new Date(ms);
    const pad = (n) => (n < 10 ? "0" + n : String(n));
    return (
      d.getUTCFullYear() +
      pad(d.getUTCMonth() + 1) +
      pad(d.getUTCDate()) +
      "T" +
      pad(d.getUTCHours()) +
      pad(d.getUTCMinutes()) +
      pad(d.getUTCSeconds()) +
      "Z"
    );
  }

  function buildTimerIcs(timer, nowMs) {
    const now = typeof nowMs === "number" ? nowMs : Date.now();
    const endMs =
      timer && timer.state === "running" && typeof timer.endAtMs === "number"
        ? timer.endAtMs
        : now + Math.max(1, (timer && timer.remainingSeconds) || (timer && timer.totalSeconds) || 60) * 1000;
    const endEventMs = endMs + 60 * 1000;
    const title = ((timer && timer.recipeTitle) ? timer.recipeTitle + " — " : "") + ((timer && timer.label) || "Kitchen Timer");
    const uid = ((timer && timer.id) || "timer-" + now).replace(/[^a-zA-Z0-9_-]/g, "-") + "@doxtr-saffron";
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Doxtr Saffron//Kitchen Timers//EN",
      "CALSCALE:GREGORIAN",
      "BEGIN:VEVENT",
      "UID:" + uid,
      "DTSTAMP:" + formatIcsUtc(now),
      "DTSTART:" + formatIcsUtc(endMs),
      "DTEND:" + formatIcsUtc(endEventMs),
      "SUMMARY:" + icsEscape("Timer Done: " + title),
      "DESCRIPTION:" + icsEscape("Kitchen timer from Doxtr Saffron" + (timer && timer.recipeUrl ? " — " + timer.recipeUrl : "")),
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      "TRIGGER:PT0S",
      "DESCRIPTION:" + icsEscape("Timer Done: " + title),
      "END:VALARM",
      "END:VEVENT",
      "END:VCALENDAR",
    ];
    return lines.join("\r\n") + "\r\n";
  }

  // -------------------------------------------------------------------------
  // Browser runtime controller
  // -------------------------------------------------------------------------
  let swReg = null;
  let bc = null;
  let tickId = null;
  let titleFlashId = null;
  let originalDocTitle = "";
  let dockOpen = false;
  let audioCtx = null;
  let audioUnlocked = false;
  let audioBlocked = false;
  let alarmIntervalId = null;
  let alarmCycleCount = 0;
  let cachedAudio = {};
  let activeFallbackAudio = null;
  let unlockListenersAttached = false;

  function removeUnlockListeners() {
    if (!unlockListenersAttached || typeof document === "undefined") return;
    document.removeEventListener("pointerdown", handleFirstGesture, true);
    document.removeEventListener("keydown", handleFirstGesture, true);
    unlockListenersAttached = false;
  }

  function handleFirstGesture() {
    unlockAudio();
  }

  function attachUnlockListeners() {
    if (unlockListenersAttached || typeof document === "undefined") return;
    document.addEventListener("pointerdown", handleFirstGesture, { capture: true, passive: true });
    document.addEventListener("keydown", handleFirstGesture, { capture: true, passive: true });
    unlockListenersAttached = true;
  }

  function unlockAudio() {
    try {
      const AC = typeof window !== "undefined" ? (window.AudioContext || window.webkitAudioContext) : null;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === "suspended") {
        audioCtx.resume().then(() => {
          if (audioCtx && audioCtx.state === "running") {
            audioUnlocked = true;
            audioBlocked = false;
            removeUnlockListeners();
          }
        }).catch(() => {});
      }
      if (typeof audioCtx.createBuffer === "function" && typeof audioCtx.createBufferSource === "function") {
        const silent = audioCtx.createBuffer(1, 1, 22050);
        const src = audioCtx.createBufferSource();
        src.buffer = silent;
        src.connect(audioCtx.destination);
        src.start(0);
      }
      audioUnlocked = true;
      audioBlocked = false;
      if (audioCtx.state === "running") {
        removeUnlockListeners();
      }
    } catch (_) {}
  }

  function playWebAudioTone(tone) {
    try {
      if (!audioCtx || audioCtx.state !== "running") return false;
      const base = audioCtx.currentTime;
      if (tone === "alarm") {
        [0, 0.165, 0.33, 0.495].forEach((offset) => {
          [
            { freq: 880, gain: 0.22 },
            { freq: 1760, gain: 0.11 },
            { freq: 2640, gain: 0.07 },
          ].forEach((partial) => {
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.type = "triangle";
            osc.frequency.setValueAtTime(partial.freq, base + offset);
            gain.gain.setValueAtTime(0.0001, base + offset);
            gain.gain.exponentialRampToValueAtTime(partial.gain, base + offset + 0.008);
            gain.gain.exponentialRampToValueAtTime(partial.gain * 0.9, base + offset + 0.082);
            gain.gain.exponentialRampToValueAtTime(0.0001, base + offset + 0.098);
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            osc.start(base + offset);
            osc.stop(base + offset + 0.11);
          });
        });
      } else if (tone === "bell") {
        [0, 0.42].forEach((offset) => {
          [
            { freq: 1046.5, gain: 0.24 },
            { freq: 2093, gain: 0.12 },
            { freq: 3136, gain: 0.06 },
          ].forEach((partial) => {
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.type = "sine";
            osc.frequency.setValueAtTime(partial.freq, base + offset);
            gain.gain.setValueAtTime(0.0001, base + offset);
            gain.gain.exponentialRampToValueAtTime(partial.gain, base + offset + 0.005);
            gain.gain.exponentialRampToValueAtTime(0.0001, base + offset + 0.52);
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            osc.start(base + offset);
            osc.stop(base + offset + 0.55);
          });
        });
      } else {
        [659.25, 880, 1046.5].forEach((freq, i) => {
          const offset = i * 0.16;
          [
            { mult: 1, gain: 0.28 },
            { mult: 2, gain: 0.08 },
          ].forEach((partial) => {
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.type = "sine";
            osc.frequency.setValueAtTime(freq * partial.mult, base + offset);
            gain.gain.setValueAtTime(0.0001, base + offset);
            gain.gain.exponentialRampToValueAtTime(partial.gain, base + offset + 0.014);
            gain.gain.exponentialRampToValueAtTime(0.0001, base + offset + 0.38);
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            osc.start(base + offset);
            osc.stop(base + offset + 0.41);
          });
        });
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function refreshAlarmBanner(timers) {
    if (typeof document === "undefined") return;
    const dock = document.getElementById("doxtr-timer-dock");
    if (!dock) return;
    const banner = dock.querySelector("[data-saffron-timer-alarm-banner]");
    const bannerText = dock.querySelector("[data-saffron-timer-alarm-text]");
    const ringing = (timers || []).filter((t) => t && t.state === "finished" && !t.silenced);
    dock.classList.toggle("is-ringing", ringing.length > 0);
    if (banner) banner.hidden = ringing.length === 0;
    if (bannerText && ringing.length > 0) {
      const first = ringing[0];
      const name = (first.recipeTitle ? first.recipeTitle + " — " : "") + (first.label || "Timer");
      bannerText.textContent = audioBlocked
        ? "🔔 Timer finished! Tap to hear or stop alarm"
        : "🔔 Alarm ringing — " + name + (ringing.length > 1 ? " (+" + (ringing.length - 1) + ")" : "");
    }
  }

  function playFallbackAudio(tone) {
    try {
      if (typeof Audio !== "function") return;
      if (!cachedAudio[tone]) {
        cachedAudio[tone] = new Audio(buildAlarmWavDataUri(tone));
        cachedAudio[tone].preload = "auto";
      }
      const el = cachedAudio[tone];
      if (activeFallbackAudio && activeFallbackAudio !== el) {
        try {
          activeFallbackAudio.pause();
          activeFallbackAudio.currentTime = 0;
        } catch (_) {}
      }
      activeFallbackAudio = el;
      el.currentTime = 0;
      el.volume = 0.85;
      const p = el.play();
      if (p && typeof p.then === "function") {
        p.then(() => {
          audioBlocked = false;
          refreshAlarmBanner(reconcileTimers(loadTimers(), Date.now()).timers);
        }).catch(() => {
          audioBlocked = true;
          refreshAlarmBanner(reconcileTimers(loadTimers(), Date.now()).timers);
        });
      }
    } catch (_) {
      audioBlocked = true;
      refreshAlarmBanner(reconcileTimers(loadTimers(), Date.now()).timers);
    }
  }

  function playAlarmBurst(toneOverride) {
    const tone = isValidTone(toneOverride) ? toneOverride : loadSoundSettings().tone;
    const playedWebAudio = playWebAudioTone(tone);
    if (!playedWebAudio) {
      if (audioCtx && audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }
      playFallbackAudio(tone);
    }
    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate([260, 110, 260, 110, 360]);
      }
    } catch (_) {}
  }

  function isAlarmRinging() {
    return alarmIntervalId !== null;
  }

  function stopAlarmLoop() {
    if (alarmIntervalId !== null) {
      clearInterval(alarmIntervalId);
      alarmIntervalId = null;
    }
    alarmCycleCount = 0;
    if (activeFallbackAudio) {
      try {
        activeFallbackAudio.pause();
        activeFallbackAudio.currentTime = 0;
      } catch (_) {}
    }
    audioBlocked = false;
  }

  function startAlarmLoop() {
    if (!loadSoundSettings().enabled) return;
    if (alarmIntervalId !== null) return;
    alarmCycleCount = 0;
    playAlarmBurst();
    alarmIntervalId = setInterval(() => {
      alarmCycleCount += 1;
      if (!loadSoundSettings().enabled || alarmCycleCount >= MAX_ALARM_CYCLES) {
        stopAlarmLoop();
        refreshAlarmBanner(reconcileTimers(loadTimers(), Date.now()).timers);
        return;
      }
      playAlarmBurst();
    }, ALARM_INTERVAL_MS);
  }

  function silenceAllAlarms() {
    unlockAudio();
    stopAlarmLoop();
    const cur = reconcileTimers(loadTimers(), Date.now()).timers;
    const next = cur.map((t) =>
      t.state === "finished" ? Object.assign({}, t, { silenced: true, notified: true }) : t
    );
    saveTimers(next);
    if (bc) {
      try {
        bc.postMessage({ type: "SILENCE_ALARM" });
      } catch (_) {}
    }
    broadcast(next);
    renderUI(next);
  }

  function silenceTimer(timerId) {
    unlockAudio();
    const cur = reconcileTimers(loadTimers(), Date.now()).timers;
    const next = cur.map((t) =>
      t.id === timerId ? Object.assign({}, t, { silenced: true, notified: true }) : t
    );
    const stillRinging = hasRingingTimers(next);
    if (!stillRinging) {
      stopAlarmLoop();
      if (bc) {
        try {
          bc.postMessage({ type: "SILENCE_ALARM" });
        } catch (_) {}
      }
    }
    saveTimers(next);
    broadcast(next);
    renderUI(next);
  }

  function rootBaseUrl() {
    try {
      const rel = (document.body && document.body.dataset.saffronRoot) || "./";
      return new URL(rel, window.location.href).href;
    } catch (_) {
      return window.location.href;
    }
  }

  function syncServiceWorker(timers) {
    if (!swReg || !swReg.active) return;
    try {
      swReg.active.postMessage({
        type: "SYNC_TIMERS",
        timers,
        rootUrl: rootBaseUrl(),
      });
    } catch (_) {}
  }

  function broadcast(timers) {
    syncServiceWorker(timers);
    if (bc) {
      try {
        bc.postMessage({ type: "UPDATE", timers });
      } catch (_) {}
    }
  }

  function showNotificationFor(timer) {
    const title = "Timer Done: " + (timer.recipeTitle ? timer.recipeTitle + " — " : "") + timer.label;
    const body = timer.recipeTitle ? "Tap to return to " + timer.recipeTitle : "Your kitchen timer finished.";
    const opts = {
      body,
      tag: timer.id,
      requireInteraction: true,
      silent: false,
      data: { url: timer.recipeUrl || rootBaseUrl() },
    };
    if (swReg && typeof swReg.showNotification === "function" && typeof Notification !== "undefined" && Notification.permission === "granted") {
      swReg.showNotification(title, opts).catch(() => {});
      return;
    }
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      try {
        const n = new Notification(title, opts);
        n.onclick = () => {
          window.focus();
          if (timer.recipeUrl) window.location.href = timer.recipeUrl;
          n.close();
        };
      } catch (_) {}
    }
  }

  function stopTitleFlash() {
    if (titleFlashId !== null) {
      clearInterval(titleFlashId);
      titleFlashId = null;
      if (originalDocTitle) document.title = originalDocTitle;
    }
  }

  function updateTitleFlash(timers) {
    const finished = timers.filter((t) => t.state === "finished");
    if (!finished.length) {
      stopTitleFlash();
      return;
    }
    if (titleFlashId !== null) return;
    originalDocTitle = document.title;
    let toggle = false;
    titleFlashId = setInterval(() => {
      toggle = !toggle;
      const first = finished[0];
      document.title = toggle
        ? "⏰ Done: " + first.label + (finished.length > 1 ? " (+" + (finished.length - 1) + ")" : "")
        : originalDocTitle;
    }, 1200);
  }

  function downloadIcs(timer) {
    const ics = buildTimerIcs(timer, Date.now());
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const slug = String(timer.label || "timer").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "timer";
    a.download = "saffron-timer-" + slug + ".ics";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function getCurrentTimers() {
    const now = Date.now();
    const rec = reconcileTimers(loadTimers(), now);
    if (rec.newlyFinished.length) {
      let hasFresh = false;
      const newlyIds = new Set(rec.newlyFinished.map((nf) => nf.id));
      rec.timers.forEach((t) => {
        if (newlyIds.has(t.id)) {
          t.notified = true;
          const ageMs = now - (t.finishedAtMs || now);
          if (ageMs <= STALE_CATCHUP_MS) {
            t.silenced = false;
            hasFresh = true;
          } else {
            t.silenced = true;
          }
          showNotificationFor(t);
        }
      });
      if (loadSoundSettings().enabled) {
        if (hasFresh) {
          startAlarmLoop();
        } else {
          playAlarmBurst();
        }
      }
      saveTimers(rec.timers);
      broadcast(rec.timers);
      dockOpen = true;
    } else if (!hasRingingTimers(rec.timers) && alarmIntervalId !== null) {
      stopAlarmLoop();
    }
    return rec.timers;
  }

  function mutateTimers(fn) {
    const current = getCurrentTimers();
    const next = fn(current, Date.now());
    if (!hasRingingTimers(next) && alarmIntervalId !== null) {
      stopAlarmLoop();
      if (bc) {
        try {
          bc.postMessage({ type: "SILENCE_ALARM" });
        } catch (_) {}
      }
    }
    saveTimers(next);
    broadcast(next);
    renderUI(next);
    return next;
  }

  function hydrateRecipePills(scope) {
    const rootEl = scope || document;
    const timers = reconcileTimers(loadTimers(), Date.now()).timers;
    const byId = new Map();
    timers.forEach((t) => byId.set(t.id, t));
    rootEl.querySelectorAll("[data-saffron-timer-seconds]").forEach((pill) => {
      const key = pill.dataset.saffronTimerKey || "";
      const textEl = pill.querySelector(".saffron-timer-text") || pill;
      const origLabel = pill.dataset.timerLabel || formatClock(parseInt(pill.dataset.saffronTimerSeconds || "60", 10));
      const t = byId.get(key);
      if (!t) {
        pill.classList.remove("is-running", "is-finished");
        textEl.textContent = origLabel;
        return;
      }
      if (t.state === "running") {
        pill.classList.add("is-running");
        pill.classList.remove("is-finished");
        textEl.textContent = formatClock(t.remainingSeconds);
      } else if (t.state === "paused") {
        pill.classList.remove("is-running", "is-finished");
        textEl.textContent = formatClock(t.remainingSeconds) + " ❚❚";
      } else if (t.state === "finished") {
        pill.classList.remove("is-running");
        pill.classList.add("is-finished");
        textEl.textContent = "Done!";
      }
    });
  }

  function renderDock(timers) {
    const badge = document.querySelector("[data-saffron-timer-badge]");
    const headerBtn = document.querySelector("[data-saffron-timer-tray-toggle]");
    const dock = document.getElementById("doxtr-timer-dock");
    const listEl = dock ? dock.querySelector("[data-saffron-timer-list]") : null;
    const countEl = dock ? dock.querySelector("[data-saffron-timer-dock-count]") : null;
    const permBtn = dock ? dock.querySelector("[data-saffron-timer-notify-btn]") : null;
    const soundBtn = dock ? dock.querySelector("[data-saffron-timer-sound-toggle]") : null;
    const toneSel = dock ? dock.querySelector("[data-saffron-timer-tone]") : null;
    const soundSettings = loadSoundSettings();
    const activeCount = timers.filter((t) => t.state === "running" || t.state === "finished").length;
    const hasFinished = timers.some((t) => t.state === "finished");

    if (soundBtn) {
      soundBtn.textContent = soundSettings.enabled ? "🔊 Sound On" : "🔇 Muted";
      soundBtn.setAttribute("aria-pressed", String(soundSettings.enabled));
      soundBtn.classList.toggle("is-active", soundSettings.enabled);
    }
    if (toneSel && toneSel.value !== soundSettings.tone) {
      toneSel.value = soundSettings.tone;
    }

    if (badge) {
      badge.textContent = String(timers.length);
      badge.hidden = timers.length === 0;
      badge.classList.toggle("is-alert", hasFinished);
    }
    if (headerBtn) {
      headerBtn.classList.toggle("has-timers", activeCount > 0);
      headerBtn.classList.toggle("has-finished", hasFinished);
    }
    if (countEl) {
      countEl.textContent = timers.length ? timers.length + " active" : "No timers";
    }
    if (permBtn) {
      if (typeof Notification === "undefined") {
        permBtn.hidden = true;
      } else if (Notification.permission === "granted") {
        permBtn.textContent = "Alerts On";
        permBtn.disabled = true;
        permBtn.classList.add("is-active");
      } else if (Notification.permission === "denied") {
        permBtn.textContent = "Alerts Blocked";
        permBtn.disabled = true;
      } else {
        permBtn.textContent = "Enable Browser Alerts";
        permBtn.disabled = false;
      }
    }
    if (!dock || !listEl) return;

    refreshAlarmBanner(timers);

    // Show dock automatically when user has timers and dockOpen is true
    dock.hidden = !dockOpen;
    if (timers.length === 0) {
      listEl.innerHTML = '<p class="saffron-dock-empty">Click any timer pill in a recipe — or add one below — to track multiple dishes while browsing.</p>';
      return;
    }

    const now = Date.now();
    listEl.innerHTML = "";
    timers.forEach((t) => {
      const row = document.createElement("div");
      const isRingingRow = t.state === "finished" && !t.silenced;
      row.className = "saffron-dock-item is-" + t.state + (isRingingRow ? " is-ringing" : "");
      row.dataset.timerId = t.id;

      const top = document.createElement("div");
      top.className = "saffron-dock-item-top";

      const meta = document.createElement("div");
      meta.className = "saffron-dock-item-meta";

      const link = document.createElement("a");
      link.className = "saffron-dock-item-recipe";
      link.textContent = t.recipeTitle || "Kitchen Timer";
      link.href = t.recipeUrl || "#";
      if (!t.recipeUrl) {
        link.addEventListener("click", (e) => e.preventDefault());
      }
      meta.appendChild(link);

      const lbl = document.createElement("span");
      lbl.className = "saffron-dock-item-label";
      lbl.textContent = t.label;
      meta.appendChild(lbl);
      top.appendChild(meta);

      const clock = document.createElement("span");
      clock.className = "saffron-dock-item-clock";
      if (t.state === "finished") {
        const ago = t.finishedAtMs ? " (" + formatAgo(now - t.finishedAtMs) + ")" : "";
        clock.textContent = "Done!" + ago;
      } else {
        clock.textContent = formatClock(t.remainingSeconds);
      }
      top.appendChild(clock);
      row.appendChild(top);

      const actions = document.createElement("div");
      actions.className = "saffron-dock-item-actions";

      function mkBtn(text, cls, onClick, title) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "saffron-dock-btn " + (cls || "");
        b.textContent = text;
        if (title) b.title = title;
        b.addEventListener("click", onClick);
        return b;
      }

      if (t.state === "finished" && !t.silenced) {
        actions.appendChild(
          mkBtn("Silence", "is-primary", () => silenceTimer(t.id), "Silence this timer alarm")
        );
      }

      if (t.state === "running") {
        actions.appendChild(
          mkBtn("Pause", "", () => {
            unlockAudio();
            mutateTimers((arr, n) =>
              arr.map((item) =>
                item.id === t.id
                  ? Object.assign({}, item, {
                      state: "paused",
                      remainingSeconds: Math.max(1, Math.ceil((item.endAtMs - n) / 1000)),
                      endAtMs: null,
                    })
                  : item
              )
            );
          })
        );
      } else if (t.state === "paused") {
        actions.appendChild(
          mkBtn("Resume", "is-primary", () => {
            unlockAudio();
            mutateTimers((arr, n) =>
              arr.map((item) =>
                item.id === t.id
                  ? Object.assign({}, item, {
                      state: "running",
                      endAtMs: n + Math.max(1, item.remainingSeconds) * 1000,
                      notified: false,
                      silenced: false,
                      finishedAtMs: null,
                    })
                  : item
              )
            );
          })
        );
      }

      actions.appendChild(
        mkBtn("+1m", "", () => {
          unlockAudio();
          mutateTimers((arr, n) =>
            arr.map((item) => {
              if (item.id !== t.id) return item;
              const add = 60;
              if (item.state === "running") {
                return Object.assign({}, item, {
                  totalSeconds: item.totalSeconds + add,
                  endAtMs: item.endAtMs + add * 1000,
                  remainingSeconds: Math.ceil((item.endAtMs + add * 1000 - n) / 1000),
                });
              }
              return Object.assign({}, item, {
                state: "paused",
                totalSeconds: item.totalSeconds + add,
                remainingSeconds: Math.max(0, item.remainingSeconds) + add,
                notified: false,
                silenced: false,
                finishedAtMs: null,
              });
            })
          );
        }, "Add 1 minute")
      );

      actions.appendChild(
        mkBtn("Reset", "", () => {
          unlockAudio();
          mutateTimers((arr) =>
            arr.map((item) =>
              item.id === t.id
                ? Object.assign({}, item, {
                    state: "paused",
                    remainingSeconds: item.totalSeconds,
                    endAtMs: null,
                    notified: false,
                    silenced: false,
                    finishedAtMs: null,
                  })
                : item
            )
          );
        })
      );

      actions.appendChild(
        mkBtn("Alarm (.ics)", "", () => downloadIcs(t), "Download OS calendar alarm so it rings even if the browser is closed")
      );

      actions.appendChild(
        mkBtn("×", "is-dismiss", () => {
          mutateTimers((arr) => arr.filter((item) => item.id !== t.id));
        }, "Dismiss timer")
      );

      row.appendChild(actions);
      listEl.appendChild(row);
    });
  }

  function renderUI(timers) {
    hydrateRecipePills(document);
    renderDock(timers);
    updateTitleFlash(timers);
  }

  function toggleRecipePill(pill) {
    unlockAudio();
    const key = pill.dataset.saffronTimerKey || "recipe::" + (pill.dataset.timerLabel || "timer");
    const totalSecs = parseInt(pill.dataset.saffronTimerSeconds || "60", 10);
    const label = pill.dataset.timerLabel || formatClock(totalSecs);
    const recipeId = pill.dataset.recipeId || "recipe";
    const recipeTitle = pill.dataset.recipeTitle || document.title;
    const recipeUrl = window.location.href.split("#")[0] + (recipeId ? "#" + recipeId : "");

    dockOpen = true;
    mutateTimers((arr, now) => {
      const existing = arr.find((t) => t.id === key);
      if (!existing) {
        return upsertTimer(arr, {
          id: key,
          recipeId,
          recipeTitle,
          label,
          recipeUrl,
          totalSeconds: totalSecs,
          remainingSeconds: totalSecs,
          endAtMs: now + totalSecs * 1000,
          state: "running",
          notified: false,
          silenced: false,
          finishedAtMs: null,
        }, now);
      }
      if (existing.state === "running") {
        return arr.map((t) =>
          t.id === key
            ? Object.assign({}, t, {
                state: "paused",
                remainingSeconds: Math.max(1, Math.ceil((t.endAtMs - now) / 1000)),
                endAtMs: null,
              })
            : t
        );
      }
      if (existing.state === "finished") {
        return arr.filter((t) => t.id !== key);
      }
      return arr.map((t) =>
        t.id === key
          ? Object.assign({}, t, {
              state: "running",
              endAtMs: now + Math.max(1, t.remainingSeconds) * 1000,
              notified: false,
              silenced: false,
              finishedAtMs: null,
            })
          : t
      );
    });
  }

  function resetRecipePill(pill) {
    const key = pill.dataset.saffronTimerKey || "";
    if (!key) return;
    mutateTimers((arr) => arr.filter((t) => t.id !== key));
  }

  function registerServiceWorker() {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    const proto = window.location.protocol;
    const host = window.location.hostname;
    const allowed = proto === "https:" || host === "localhost" || host === "127.0.0.1";
    if (!allowed) return;
    const swUrl = new URL("doxtr-saffron-sw.js", rootBaseUrl()).href;
    navigator.serviceWorker.addEventListener("message", (ev) => {
      if (ev.data && ev.data.type === "TIMER_EXPIRED") {
        renderUI(getCurrentTimers());
      }
    });
    navigator.serviceWorker
      .register(swUrl)
      .then((reg) => {
        swReg = reg;
        syncServiceWorker(loadTimers());
      })
      .catch(() => {});
  }

  function bindDockControls() {
    const headerBtn = document.querySelector("[data-saffron-timer-tray-toggle]");
    const dock = document.getElementById("doxtr-timer-dock");
    if (headerBtn) {
      headerBtn.addEventListener("click", () => {
        dockOpen = !dockOpen;
        renderDock(getCurrentTimers());
      });
    }
    if (!dock) return;
    const closeBtn = dock.querySelector("[data-saffron-timer-dock-close]");
    if (closeBtn) {
      closeBtn.addEventListener("click", () => {
        dockOpen = false;
        dock.hidden = true;
      });
    }
    const stopAlarmBtn = dock.querySelector("[data-saffron-timer-stop-alarm]");
    if (stopAlarmBtn) {
      stopAlarmBtn.addEventListener("click", () => silenceAllAlarms());
    }
    const soundBtn = dock.querySelector("[data-saffron-timer-sound-toggle]");
    if (soundBtn) {
      soundBtn.addEventListener("click", () => {
        unlockAudio();
        const cur = loadSoundSettings();
        const next = saveSoundSettings({ enabled: !cur.enabled, tone: cur.tone });
        if (!next.enabled) {
          stopAlarmLoop();
        }
        if (bc) {
          try {
            bc.postMessage({ type: "SOUND_SETTINGS", settings: next });
          } catch (_) {}
        }
        renderDock(reconcileTimers(loadTimers(), Date.now()).timers);
      });
    }
    const toneSel = dock.querySelector("[data-saffron-timer-tone]");
    if (toneSel) {
      toneSel.addEventListener("change", () => {
        unlockAudio();
        const cur = loadSoundSettings();
        const next = saveSoundSettings({ enabled: cur.enabled, tone: toneSel.value });
        if (bc) {
          try {
            bc.postMessage({ type: "SOUND_SETTINGS", settings: next });
          } catch (_) {}
        }
        renderDock(reconcileTimers(loadTimers(), Date.now()).timers);
      });
    }
    const testBtn = dock.querySelector("[data-saffron-timer-sound-test]");
    if (testBtn) {
      testBtn.addEventListener("click", () => {
        unlockAudio();
        playAlarmBurst(loadSoundSettings().tone);
      });
    }
    const permBtn = dock.querySelector("[data-saffron-timer-notify-btn]");
    if (permBtn && typeof Notification !== "undefined") {
      permBtn.addEventListener("click", async () => {
        unlockAudio();
        try {
          await Notification.requestPermission();
        } catch (_) {}
        renderDock(getCurrentTimers());
      });
    }
    const form = dock.querySelector("[data-saffron-timer-custom-form]");
    if (form) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        unlockAudio();
        const labelInp = form.querySelector("[data-saffron-timer-custom-label]");
        const minInp = form.querySelector("[data-saffron-timer-custom-minutes]");
        const mins = parseFloat(String((minInp && minInp.value) || "").replace(",", "."));
        if (!Number.isFinite(mins) || mins <= 0) return;
        const secs = Math.max(1, Math.round(mins * 60));
        const label = ((labelInp && labelInp.value) || "").trim() || mins + " min timer";
        const id = "custom::" + Date.now();
        dockOpen = true;
        mutateTimers((arr, now) =>
          upsertTimer(arr, {
            id,
            recipeId: "custom",
            recipeTitle: "Custom Timer",
            label,
            recipeUrl: window.location.href,
            totalSeconds: secs,
            remainingSeconds: secs,
            endAtMs: now + secs * 1000,
            state: "running",
          }, now)
        );
        if (labelInp) labelInp.value = "";
        if (minInp) minInp.value = "";
      });
    }
    const clearDoneBtn = dock.querySelector("[data-saffron-timer-clear-done]");
    if (clearDoneBtn) {
      clearDoneBtn.addEventListener("click", () => {
        mutateTimers((arr) => arr.filter((t) => t.state !== "finished"));
      });
    }
  }

  function boot() {
    if (typeof document === "undefined") return;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        bc = new BroadcastChannel(CHANNEL_NAME);
        bc.onmessage = (ev) => {
          if (!ev.data) return;
          if (ev.data.type === "SILENCE_ALARM") {
            stopAlarmLoop();
            renderUI(reconcileTimers(loadTimers(), Date.now()).timers);
          } else if (ev.data.type === "SOUND_SETTINGS") {
            if (!loadSoundSettings().enabled) stopAlarmLoop();
            renderDock(reconcileTimers(loadTimers(), Date.now()).timers);
          } else if (ev.data.type === "UPDATE") {
            const rec = reconcileTimers(loadTimers(), Date.now());
            if (!hasRingingTimers(rec.timers)) stopAlarmLoop();
            renderUI(rec.timers);
          }
        };
      } catch (_) {}
    }
    window.addEventListener("storage", (ev) => {
      if (ev.key === STORAGE_KEY) {
        const rec = reconcileTimers(loadTimers(), Date.now());
        if (!hasRingingTimers(rec.timers)) stopAlarmLoop();
        renderUI(rec.timers);
      } else if (ev.key === SOUND_STORAGE_KEY) {
        if (!loadSoundSettings().enabled) stopAlarmLoop();
        renderDock(reconcileTimers(loadTimers(), Date.now()).timers);
      }
    });
    attachUnlockListeners();
    bindDockControls();
    registerServiceWorker();

    const initial = getCurrentTimers();
    if (initial.some((t) => t.state === "running" || t.state === "finished")) {
      dockOpen = true;
    }
    renderUI(initial);

    if (tickId !== null) clearInterval(tickId);
    tickId = setInterval(() => {
      const cur = getCurrentTimers();
      renderUI(cur);
    }, 1000);
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", boot);
    } else {
      boot();
    }
  }

  return {
    STORAGE_KEY,
    SOUND_STORAGE_KEY,
    ALARM_TONES,
    formatClock,
    loadTimers,
    saveTimers,
    loadSoundSettings,
    saveSoundSettings,
    hasRingingTimers,
    buildAlarmWavDataUri,
    isAlarmRinging,
    playAlarmBurst,
    silenceAllAlarms,
    stopAlarmLoop,
    reconcileTimers,
    upsertTimer,
    buildTimerIcs,
    toggleRecipePill,
    resetRecipePill,
    hydrateRecipePills,
    boot,
  };
});
