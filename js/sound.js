/* =========================================================================
   sound.js — optional sound effects and relaxing hotel lobby jazz.
   Always starts silent: nothing is downloaded or played until the visitor presses the
   speaker button. The choice is remembered on their device.
   The files live in /audio. The effects were made once with ElevenLabs (tools/make-sounds.mjs),
   so visits never call ElevenLabs and no key is on the site. The music is an original tune
   whose last bar (3 seconds) only rings out, under the first bar. If an effect file is missing,
   a simple built-in tone plays instead; if the music is missing, there is just no music.
   ========================================================================= */
(function () {
    'use strict';

    const FX = window.FX;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const themeToggle = document.getElementById('theme-toggle');
    if (!FX || !AudioCtx || !themeToggle) return;

    const MUSIC = { src: 'audio/music.mp3', volume: 0.3, blend: 3 };   // blend: seconds of overlap when it loops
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
    const KEY = 'sound';
    const SPOT = 'sound-music-at';   // where the music was, so it carries on from page to page

    let on = false, ctx = null, lastEffect = 0;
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
        button.setAttribute('aria-label', on ? 'Turn sound off' : 'Turn sound on');
        button.title = on ? 'Sound is on' : 'Sound is off';
        button.firstChild.className = 'fas ' + (on ? 'fa-volume-high' : 'fa-volume-xmark');
        button.classList.toggle('is-on', on);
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

    /* ---------- Music: two players that overlap at the loop point, so there is no gap ---------- */
    const music = {
        players: [], current: 0, timer: 0, failed: false,
        start() {
            if (this.failed) return;
            if (!this.players.length) {
                this.players = [0, 1].map(() => {
                    const a = new Audio();
                    a.preload = 'auto';
                    a.volume = 0;
                    a.addEventListener('error', () => { this.failed = true; clearInterval(this.timer); });
                    a.src = MUSIC.src;
                    return a;
                });
                const spot = parseFloat(store(session, SPOT)) || 0, first = this.players[0];
                if (spot) first.addEventListener('loadedmetadata', () => { if (spot < first.duration - MUSIC.blend) first.currentTime = spot; }, { once: true });
            }
            this.players[this.current].play().catch(() => {});
            clearInterval(this.timer);
            this.timer = setInterval(() => this.tick(), 100);
        },
        tick() {
            const now = this.players[this.current], other = this.players[1 - this.current];
            const goal = on && !document.hidden ? MUSIC.volume : 0;
            const ease = (a, to, step) => { a.volume = Math.max(0, Math.min(1, a.volume + Math.max(-step, Math.min(step, to - a.volume)))); };
            ease(now, goal, MUSIC.volume / 12);
            ease(other, 0, MUSIC.volume / (MUSIC.blend * 10));
            if (!other.paused && other.volume === 0) other.pause();
            if (goal && now.duration && now.duration - now.currentTime < MUSIC.blend && other.paused) {
                other.currentTime = 0;
                other.play().catch(() => {});
                this.current = 1 - this.current;
            }
            if (!goal && now.volume === 0) { this.players.forEach(p => p.pause()); clearInterval(this.timer); }
        },
        remember() { const p = this.players[this.current]; if (p && p.currentTime) store(session, SPOT, p.currentTime.toFixed(1)); }
    };

    /* ---------- On and off ---------- */
    function wake() {
        if (!ctx) ctx = new AudioCtx();
        loadEffects();
        return ctx.state === 'running' ? Promise.resolve() : ctx.resume();
    }
    function setOn(next) {
        on = next;
        store(local, KEY, on ? 'on' : 'off');
        paint();
        if (on) { wake().then(() => play('open')).catch(() => {}); music.start(); }
    }
    button.addEventListener('click', () => setOn(!on));

    // Coming back with sound left on: browsers want one tap or key press before a page may make sound
    if (store(local, KEY) === 'on') {
        on = true;
        const begin = (e) => {
            ['pointerup', 'keydown'].forEach(t => removeEventListener(t, begin, true));
            if (!on || (e && button.contains(e.target))) return;   // that press is the off switch
            wake().catch(() => {});
            music.start();
        };
        ['pointerup', 'keydown'].forEach(t => addEventListener(t, begin, true));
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
    FX.on('visibility', ({ visible }) => { if (on && visible && music.players.length) music.start(); });
    addEventListener('pagehide', () => music.remember());
})();
