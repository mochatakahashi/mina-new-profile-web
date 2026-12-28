/* =========================================================================
   make-sounds.mjs — makes the site's audio files with ElevenLabs.
   Run it on your own computer, from the project folder:

       node tools/make-sounds.mjs            makes the files that don't exist yet
       node tools/make-sounds.mjs music      makes one again (or: tap sent ...)

   It asks for your ElevenLabs API key. The key is hidden while you paste it, is used only
   for these requests, and is never saved. Do not put it in any file of this project.
   ========================================================================= */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'audio');
const API = 'https://api.elevenlabs.io/v1';

/* Change a description and run the script with that name to get a new version */
const EFFECTS = {
    tap: [0.5, 'Very short soft bubble tap, gentle user interface click, clean, no reverb'],
    open: [0.8, 'Soft airy whoosh rising with a light glassy sparkle, user interface panel opening, gentle'],
    close: [0.6, 'Soft airy whoosh falling, user interface panel closing, short and gentle'],
    theme: [1.5, 'Warm magical chime, three soft bell notes going up, dreamy, night turning into morning'],
    mochi: [0.9, 'Cute tiny cloud creature happy chirp, two playful squeaky notes, soft and friendly'],
    sent: [1.8, 'Gentle success chime with a paper plane whoosh flying away, warm and happy'],
    cloud: [2.5, 'Soft twinkling stars connecting one by one into a shimmering dreamy chord, magical, gentle']
};
const MUSIC = {
    seconds: 120,
    prompt: 'Relaxing hotel lobby jazz, quiet background music for a calm evening lounge. '
        + 'Soft jazz piano, warm upright bass, light brushed drums and a few mellow saxophone phrases, slow gentle swing, 80 BPM, smooth, elegant and cozy. '
        + 'Even volume from start to end, no loud solos, no build-up, no big ending, no vocals.'
};

function askForKey() {
    if (process.env.ELEVENLABS_API_KEY) return Promise.resolve(process.env.ELEVENLABS_API_KEY.trim());
    const input = process.stdin;
    if (!input.isTTY) return Promise.reject(new Error('Run this in a terminal window so it can ask for your key.'));
    process.stdout.write('Paste your ElevenLabs API key and press Enter (it stays hidden): ');
    return new Promise((resolve, reject) => {
        let key = '';
        input.setRawMode(true);
        input.setEncoding('utf8');
        input.resume();
        const finish = (fn, value) => {
            input.setRawMode(false);
            input.pause();
            input.off('data', onData);
            process.stdout.write('\n');
            fn(value);
        };
        const onData = (chunk) => {
            for (const ch of chunk.replace(/\x1b\[20[01]~/g, '')) {
                if (ch === '\r' || ch === '\n') return finish(resolve, key.trim());
                if (ch === '\u0003') return finish(reject, new Error('Stopped.'));
                if (ch === '\u007f' || ch === '\b') key = key.slice(0, -1);
                else if (ch >= ' ') key += ch;
            }
        };
        input.on('data', onData);
    });
}

async function request(key, url, body) {
    const res = await fetch(API + url, {
        method: 'POST',
        headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });
    if (res.ok) return Buffer.from(await res.arrayBuffer());
    const text = await res.text();
    let detail = text;
    try { const d = JSON.parse(text).detail; detail = (d && (d.message || d[0]?.msg)) || (typeof d === 'string' ? d : text); } catch { /* plain text */ }
    const error = new Error(`${res.status} ${String(detail).slice(0, 300)}`);
    error.status = res.status;
    throw error;
}

const effect = (key, [seconds, text]) =>
    request(key, '/sound-generation?output_format=mp3_44100_128', { text, duration_seconds: seconds, prompt_influence: 0.5, model_id: 'eleven_text_to_sound_v3' });
const music = (key) =>
    request(key, '/music?output_format=mp3_48000_128', { prompt: MUSIC.prompt, music_length_ms: MUSIC.seconds * 1000, model_id: 'music_v2_5', force_instrumental: true });

const all = [...Object.keys(EFFECTS), 'music'];
const picked = process.argv.slice(2);
const unknown = picked.filter(n => !all.includes(n));
if (unknown.length) { console.error(`Unknown name: ${unknown.join(', ')}. Use: ${all.join(', ')}`); process.exit(1); }
const file = (name) => path.join(OUT, name + '.mp3');
const todo = picked.length ? picked : all.filter(n => !fs.existsSync(file(n)));
if (!todo.length) { console.log('All sounds already exist. Add a name to make one again, e.g. music'); process.exit(0); }

try {
    const key = await askForKey();
    if (!key) throw new Error('No key was entered.');
    fs.mkdirSync(OUT, { recursive: true });
    let failed = 0;
    for (const name of todo) {
        process.stdout.write(`${name.padEnd(6)} … `);
        try {
            const data = name === 'music' ? await music(key) : await effect(key, EFFECTS[name]);
            fs.writeFileSync(file(name), data);
            console.log(`saved audio/${name}.mp3 (${Math.round(data.length / 1024)} KB)`);
        } catch (err) {
            failed++;
            console.log('not made: ' + err.message);
            if (err.status === 401) throw new Error('ElevenLabs did not accept that key. Check that it is copied in full and allows Sound Effects and Music.');
        }
    }
    console.log(failed ? `\n${failed} not made. Run the same command again to retry only those.` : '\nDone. All sounds are in the audio folder.');
    process.exitCode = failed ? 1 : 0;
} catch (err) {
    console.error('\n' + err.message);
    process.exitCode = 1;
}
