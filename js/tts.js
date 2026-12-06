/**
 * Japanese Speech Synthesis Controller (Web Speech API)
 * Supports play, pause, resume, stop, speed adjustment (0.7x - 1.3x), and Japanese voice selection.
 */
export class JapaneseTTS {
  constructor() {
    this.synth = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
    this.state = 'idle'; // 'idle' | 'playing' | 'paused'
    this.rate = 1.0;
    this.voiceName = '';
    this.listeners = new Set();
    this._currentUtterance = null;
  }

  isSupported() {
    return Boolean(this.synth && typeof SpeechSynthesisUtterance !== 'undefined');
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _emit() {
    for (const fn of this.listeners) {
      try {
        fn(this.state);
      } catch {
        // ignore
      }
    }
  }

  getJapaneseVoices() {
    if (!this.isSupported()) return [];
    const voices = this.synth.getVoices() || [];
    return voices.filter((v) => /^ja/i.test(v.lang));
  }

  setRate(rate) {
    this.rate = Math.max(0.5, Math.min(2.0, Number(rate) || 1.0));
  }

  setVoiceName(name) {
    this.voiceName = name || '';
  }

  speak(text, { rate = null, onEnd = null } = {}) {
    if (!this.isSupported()) {
      throw new Error('您的瀏覽器目前不支援 Web Speech API 日文朗讀功能。');
    }
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return;

    this.stop();
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = 'ja-JP';
    utter.rate = rate !== null ? rate : this.rate;

    const jaVoices = this.getJapaneseVoices();
    if (jaVoices.length > 0) {
      const preferred =
        jaVoices.find((v) => v.name === this.voiceName) ||
        jaVoices.find((v) => /Kyoko|O-Ren|Nanami|Haruka|Google 日本語/i.test(v.name)) ||
        jaVoices[0];
      if (preferred) utter.voice = preferred;
    }

    utter.onstart = () => {
      this.state = 'playing';
      this._emit();
    };
    utter.onend = () => {
      this.state = 'idle';
      this._currentUtterance = null;
      this._emit();
      if (onEnd) onEnd();
    };
    utter.onerror = () => {
      this.state = 'idle';
      this._currentUtterance = null;
      this._emit();
    };

    this._currentUtterance = utter;
    this.synth.speak(utter);
  }

  pause() {
    if (!this.isSupported()) return;
    if (this.synth.speaking && !this.synth.paused) {
      this.synth.pause();
      this.state = 'paused';
      this._emit();
    }
  }

  resume() {
    if (!this.isSupported()) return;
    if (this.synth.paused) {
      this.synth.resume();
      this.state = 'playing';
      this._emit();
    }
  }

  stop() {
    if (!this.isSupported()) return;
    this.synth.cancel();
    this._currentUtterance = null;
    this.state = 'idle';
    this._emit();
  }
}
