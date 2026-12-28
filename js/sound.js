/* =========================================================================
   sound.js — relaxing hotel lobby jazz and sound effects.
   The music starts when the site opens. Many browsers only allow sound after the first tap,
   click or key press on a page; there it starts with that one, wherever it is. The speaker
   button turns everything off, and that choice is remembered on the visitor's device.
   The files live in /audio. The effects were made once with ElevenLabs (tools/make-sounds.mjs),
   so visits never call ElevenLabs and no key is on the site. The music is an original tune
   whose last bar only rings out, so it repeats on the beat. If an effect file is missing,
   a simple built-in tone plays instead; if the music is missing, there is just no music.
   ========================================================================= */
(function () {
    'use strict';

    const FX = window.FX;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const themeToggle = document.getElementById('theme-toggle');
    if (!FX || !AudioCtx || !themeToggle) return;

    const MUSIC = { src: 'audio/music.mp3', volume: 0.3 };
    // name: [volume, built-in tone as [frequency, start, length] notes]
    const EFFECTS = {
        tap: [0.35, [[620, 0, 0.06]]],
        open: [0.4, [[420, 0, 0.12], [630, 0.06, 0.16]]],
        close: [0.35, [[560, 0, 0.1], [380, 0.06, 0.14]]],
        theme: [0.45, [[523, 0, 0.2], [659, 0.09, 0.2], [784, 0.18, 0.35]]],
        mochi: [0.45, [[700, 0, 0.09], [940, 0.09, 0.09], [820, 0.18, 0.16]]],
        sent: [0.5, [[523, 0, 0.18], [784, 0.12, 0.18], [1047, 0.24, 0.5]]],
        cloud: [0.45, [[392, 0, 0.7], [587, 0.12, 0.7], [880, 0.26, 1]]]
    };
    const KEY = 'sound-choice';
    const SPOT = 'sound-music-at';   // where the music was, so it carries on from page to page

    let on = false;                  // the visitor's choice
    let playing = false;             // sound has really started on this page (this is what the button shows)
    let ctx = null, lastEffect = 0;
    const buffers = {};              // name -> AudioBuffer, or null when there is no file

    const store = (s, k, v) => { try { if (v === undefined) return s().getItem(k); s().setItem(k, v); } catch (e) { return null; } };
    const local = () => localStorage, session = () => sessionStorage;

    /* ---------- The button ---------- */
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'theme-toggle sound-toggle';
    button.innerHTML = '<i class="fas fa-volume-xmark" aria-hidden="true"></i>';
    themeToggle.before(button);
    const paint = () => {
        button.setAttribute('aria-label', playing ? 'Turn sound off' : 'Turn sound on');
        button.title = playing ? 'Sound is on' : 'Sound is off';
        button.firstChild.className = 'fas ' + (playing ? 'fa-volume-high' : 'fa-volume-xmark');
        button.classList.toggle('is-on', playing);
    };

    /* ---------- Effects ---------- */
    function loadEffects() {
        Object.keys(EFFECTS).forEach(name => {
            if (name in buffers) return;
            buffers[name] = null;
            fetch(`audio/${name}.mp3`)
                .then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('missing'))))
                .then(data => ctx.decodeAudioData(data))
                .then(buffer => { buffers[name] = buffer; })
                .catch(() => { /* the built-in tone is used */ });
        });
    }

    function play(name) {
        if (!on || !ctx || ctx.state !== 'running') return;
        lastEffect = performance.now();
        const [volume, notes] = EFFECTS[name];
        const out = ctx.createGain();
        out.gain.value = volume;
        out.connect(ctx.destination);
        if (buffers[name]) {
            const source = ctx.createBufferSource();
            source.buffer = buffers[name];
            source.connect(out);
            source.start();
            return;
        }
        notes.forEach(([freq, at, length]) => {
            const t = ctx.currentTime + at, osc = ctx.createOscillator(), env = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.value = freq;
            env.gain.setValueAtTime(0, t);
            env.gain.linearRampToValueAtTime(0.35, t + 0.012);
            env.gain.exponentialRampToValueAtTime(0.0008, t + length);
            osc.connect(env).connect(out);
            osc.start(t);
            osc.stop(t + length + 0.02);
        });
    }

    /* ---------- Music: fades in and out, repeats by itself ---------- */
    const music = {
        audio: null, level: 0, timer: 0, failed: false,
        setVolume(v) { this.audio.volume = v; },
        load() {
            const audio = this.audio = new Audio();
            audio.preload = 'auto';
            audio.loop = true;
            audio.volume = 0;
            if (audio.volume !== 0) {    // iPhones and iPads ignore volume, so there it goes through a mixer
                const mixer = context().createGain();
                mixer.gain.value = 0;
                ctx.createMediaElementSource(audio).connect(mixer).connect(ctx.destination);
                this.setVolume = (v) => { mixer.gain.value = v; };
            }
            audio.addEventListener('error', () => { this.failed = true; clearInterval(this.timer); });
            const spot = parseFloat(store(session, SPOT)) || 0;
            if (spot) audio.addEventListener('loadedmetadata', () => { if (spot < audio.duration) audio.currentTime = spot; }, { once: true });
            audio.src = MUSIC.src;
        },
        /* Answers false only when the browser wants a tap or key press first */
        start() {
            if (this.failed) return Promise.resolve(true);
            if (!this.audio) this.load();
            return this.audio.play().then(() => {
                clearInterval(this.timer);
                this.timer = setInterval(() => this.tick(), 100);
                return true;
            }, err => err.name !== 'NotAllowedError');
        },
        tick() {
            const goal = on && !document.hidden ? MUSIC.volume : 0, step = MUSIC.volume / 12;
            this.level = Math.abs(goal - this.level) <= step ? goal : this.level + Math.sign(goal - this.level) * step;
            this.setVolume(this.level);
            if (!goal && !this.level) { this.audio.pause(); clearInterval(this.timer); }
        },
        remember() { if (this.audio && this.audio.currentTime) store(session, SPOT, this.audio.currentTime.toFixed(1)); }
    };

    /* ---------- On and off ---------- */
    function context() {
        if (!ctx) ctx = new AudioCtx();
        return ctx;
    }
    function wake() {
        context();
        loadEffects();
        return ctx.state === 'running' ? Promise.resolve() : ctx.resume();
    }
    function setOn(next) {
        on = playing = next;
        store(local, KEY, on ? 'on' : 'off');
        stopWaiting();
        paint();
        if (on) { wake().then(() => play('open')).catch(() => {}); music.start(); }
    }
    button.addEventListener('click', () => setOn(!playing));

    // Sound is on unless the visitor turned it off, or asked their browser to save data. It starts
    // right away if the browser allows it. If not, the button shows "off" until the first tap or
    // key press anywhere, which starts the sound.
    const PRESSES = ['pointerup', 'keydown'];
    function carryOn(e) {
        if (!on || playing) return;
        if (e && button.contains(e.target)) return;   // the button starts the sound itself
        if (e) wake().catch(() => {});                // iPhones only allow this during the press itself
        music.start().then(allowed => {
            if (!allowed || !on || playing) return;
            playing = true;
            stopWaiting();
            paint();
            wake().catch(() => {});
        });
    }
    function stopWaiting() { PRESSES.forEach(t => removeEventListener(t, carryOn, true)); }
    const saveData = navigator.connection && navigator.connection.saveData;
    on = store(local, KEY) ? store(local, KEY) === 'on' : !saveData;
    if (on) {
        PRESSES.forEach(t => addEventListener(t, carryOn, true));
        // After the page itself has loaded, so the music never slows it down
        if (document.readyState === 'complete') carryOn(); else addEventListener('load', () => carryOn(), { once: true });
    }
    paint();

    /* ---------- What makes which sound ---------- */
    document.addEventListener('click', (e) => {
        const target = e.target instanceof Element && e.target.closest('a[href], button, [role="tab"], .topic');
        if (!target || target.closest('.theme-toggle')) return;   // the speaker and theme buttons have their own sounds
        // Wait a moment: if the click opened something, that sound plays instead
        setTimeout(() => { if (performance.now() - lastEffect > 90) play('tap'); }, 30);
    });
    FX.on('overlay', ({ open }) => play(open ? 'open' : 'close'));
    FX.on('chat', ({ open }) => play(open ? 'mochi' : 'close'));
    FX.on('theme', () => play('theme'));
    FX.on('form', () => play('sent'));
    FX.on('story', () => play('cloud'));
    FX.on('visibility', ({ visible }) => { if (playing && visible) music.start(); });
    addEventListener('pagehide', () => music.remember());
})();
