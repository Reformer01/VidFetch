const express = require('express');
const cors = require('cors');
// We conditionally require youtube-dl-exec only if we are locally running or if it's installed
let youtubedl;
try {
    youtubedl = require('youtube-dl-exec');
} catch (e) {
    youtubedl = null;
}

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

// Detect if we are on Vercel or Local
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

console.log(`🚀 Server starting in ${IS_PRODUCTION ? 'PRODUCTION (Serverless)' : 'LOCAL (Power)'} mode`);

// --- HELPER: Serverless Fetcher (Cobalt) ---
async function fetchFromExternalAPI(url, format = 'video') {
    // We use a public Cobalt instance. If this goes down, find another instance at https://instances.cobalt.tools/
    const API_INSTANCE = 'https://cobalt-api.kwiatekmiki.pl/api/json';
    
    try {
        const response = await fetch(API_INSTANCE, {
            method: 'POST',
            headers: {
                'Accept': 'application/json',
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                url: url,
                vQuality: "720", // Safe default for mobile
                aFormat: "mp3",
                isAudioOnly: format === 'audio'
            })
        });
        return await response.json();
    } catch (error) {
        console.error("External API Error:", error);
        return null;
    }
}

// --- ENDPOINT 1: GET INFO ---
app.post('/api/info', async (req, res) => {
    const { url } = req.body;
    if (!url) return res.status(400).json({ error: 'URL required' });

    try {
        // STRATEGY A: PRODUCTION (Vercel/Mobile)
        if (IS_PRODUCTION) {
            const data = await fetchFromExternalAPI(url);
            
            if (!data || data.status === 'error') {
                throw new Error('Could not fetch video info from external API.');
            }

            // Standardize the response for the Frontend
            return res.json({
                title: data.filename || "Video Found",
                thumbnail: "https://placehold.co/600x400?text=Video+Found", // Cobalt often doesn't send thumbs
                uploader: "External Source",
                platform: "Web",
                qualities: [720], // Simplified for mobile
                directUrl: data.url // <--- KEY: The direct link to the file
            });
        }

        // STRATEGY B: LOCAL (Your Computer)
        if (!youtubedl) throw new Error('youtube-dl-exec not installed');

        const output = await youtubedl(url, {
            dumpSingleJson: true,
            noCheckCertificates: true,
            noWarnings: true,
            preferFreeFormats: true,
            userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'
        });

        const formats = output.formats || [];
        const qualities = new Set();
        formats.forEach(f => { if (f.height) qualities.add(f.height); });
        const sortedQualities = Array.from(qualities).sort((a, b) => b - a);

        return res.json({
            title: output.title,
            thumbnail: output.thumbnail,
            uploader: output.uploader,
            platform: output.extractor_key,
            qualities: sortedQualities,
            directUrl: null // Local mode doesn't use direct redirects, it streams
        });

    } catch (error) {
        console.error('Info Error:', error.message);
        return res.status(500).json({ error: 'Failed to fetch video details.' });
    }
});

// --- ENDPOINT 2: DOWNLOAD ---
app.get('/download', async (req, res) => {
    const { url, quality, type, directUrl } = req.query;

    // STRATEGY A: PRODUCTION (Redirect)
    // If we have a direct URL from the external API, just send the user there.
    if (IS_PRODUCTION && directUrl && directUrl !== 'null' && directUrl !== 'undefined') {
        return res.redirect(directUrl);
    }

    // STRATEGY B: LOCAL (Stream)
    if (!url) return res.status(400).send('URL required');

    try {
        res.header('Content-Disposition', `attachment; filename="vidfetch.${type === 'audio' ? 'mp3' : 'mp4'}"`);
        
        let formatFlag;
        if (type === 'audio') {
            formatFlag = 'bestaudio/best';
        } else {
            formatFlag = `bestvideo[height<=${quality}]+bestaudio/best[height<=${quality}]/best`;
        }

        const subprocess = youtubedl.exec(url, {
            output: '-',
            format: formatFlag,
            noCheckCertificates: true
        });

        subprocess.stdout.pipe(res);
        subprocess.stderr.on('data', d => console.log(`Progress: ${d}`));

    } catch (error) {
        console.error('Stream Error:', error);
        if (!res.headersSent) res.status(500).send('Download failed');
    }
});

app.listen(PORT, () => {
    console.log(`✅ Vidfetch Hybrid Server running at http://localhost:${PORT}`);
});
