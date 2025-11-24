const express = require('express');
const cors = require('cors');

// Initialize App
const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json());

// --- 1. ENVIRONMENT CONFIG ---
// Detect if we are in Production (Vercel)
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// --- 2. HELPER: External API (Cobalt) ---
async function fetchFromExternalAPI(url, format = 'video') {
    // Primary and backup APIs in case one is down
    const APIs = [
        'https://cobalt-api.kwiatekmiki.pl/api/json',
        'https://api.cobalt.tools/api/json'
    ];

    for (const api of APIs) {
        try {
            console.log(`Trying API: ${api}`);
            const response = await fetch(api, {
                method: 'POST',
                headers: {
                    'Accept': 'application/json',
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    url: url,
                    vQuality: "720",
                    filenamePattern: "basic",
                    isAudioOnly: format === 'audio'
                })
            });
            const data = await response.json();
            if (data && data.status !== 'error') return data;
        } catch (err) {
            console.warn(`API ${api} failed, trying next...`);
        }
    }
    return null;
}

// --- 3. API ENDPOINTS ---

// Root route to confirm server is running
app.get('/', (req, res) => {
    res.send('Vidfetch Server is Running!');
});

app.post('/api/info', async (req, res) => {
    const { url } = req.body;
    if (!url) return res.status(400).json({ error: 'URL required' });

    try {
        console.log('Processing URL:', url);

        // PRODUCTION MODE (Vercel) -> Use External API
        if (IS_PRODUCTION) {
            const data = await fetchFromExternalAPI(url);
            
            if (!data) {
                console.log('All external APIs failed');
                return res.status(500).json({ error: 'All external APIs failed. Try again later.' });
            }

            console.log('External API response:', data);

            return res.json({
                title: data.filename || "Video Found",
                thumbnail: "https://placehold.co/600x400?text=Video+Preview",
                uploader: "External",
                platform: "Web",
                qualities: [720], 
                directUrl: data.url
            });
        }

        // LOCAL MODE -> Try to use local Python if available
        try {
            const youtubedl = require('youtube-dl-exec');
            const output = await youtubedl(url, {
                dumpSingleJson: true,
                noCheckCertificates: true,
                noWarnings: true,
                preferFreeFormats: true
            });
            
            return res.json({
                title: output.title,
                thumbnail: output.thumbnail,
                uploader: output.uploader,
                platform: output.extractor_key,
                qualities: [1080, 720], // Mock qualities for local
                directUrl: null
            });
        } catch (e) {
            console.log('Local Python failed, falling back to external API:', e.message);
            // If local python fails, fallback to the same logic as production
            const data = await fetchFromExternalAPI(url);
            if (!data) {
                return res.status(500).json({ error: 'Local Python failed & External API failed.' });
            }
            
            return res.json({
                title: data.filename || "Video Found",
                thumbnail: "https://placehold.co/600x400?text=Video+Preview",
                uploader: "External",
                platform: "Web",
                qualities: [720],
                directUrl: data.url
            });
        }

    } catch (error) {
        console.error('Server Error:', error.message);
        res.status(500).json({ error: 'Could not fetch video. Server busy.' });
    }
});

app.get('/download', (req, res) => {
    const { directUrl } = req.query;
    if (directUrl) {
        return res.redirect(directUrl);
    }
    res.status(400).send("Direct download not available in Serverless mode.");
});

// --- 4. EXPORT FOR VERCEL ---
// This is the magic line that fixes the 404 on Vercel
module.exports = app;

// --- 5. LISTEN FOR LOCAL ---
// Only listen if we are running directly (node server.js)
if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`✅ Server running locally at http://localhost:${PORT}`);
    });
}
