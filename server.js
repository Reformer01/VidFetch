const express = require('express');
const cors = require('cors');
const { exec } = require('child_process');

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// --- HELPER: Cobalt API (Free, No Key Required) ---
// Cobalt is a popular instance for this exact purpose
async function fetchFromExternalAPI(url) {
    const response = await fetch('https://cobalt-api.kwiatekmiki.pl/api/json', {
        method: 'POST',
        headers: {
            'Accept': 'application/json',
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            url: url,
            vQuality: "720",
            filenamePattern: "basic"
        })
    });
    return await response.json();
}

// --- ENDPOINT: Get Info ---
app.post('/api/info', async (req, res) => {
    const { url } = req.body;

    try {
        if (IS_PRODUCTION) {
            // PRODUCTION MODE: Use External API
            const data = await fetchFromExternalAPI(url);
            
            if (data.status === 'error') throw new Error('External API Error');

            res.json({
                title: data.filename || "Video Found",
                thumbnail: "https://placehold.co/600x400?text=Video+Found", // API might not return thumb
                uploader: "External Source",
                platform: "Web",
                // In prod, we often can't get the detailed quality list easily without a paid API
                qualities: [720], 
                directUrl: data.url
            });

        } else {
            // LOCAL MODE: Use your powerful Python setup
            const { spawn } = require('child_process');
            
            function executeYtDlp(args) {
                return new Promise((resolve, reject) => {
                    const ytDlpPath = 'C:\\Users\\Rick Sanchez\\AppData\\Roaming\\Python\\Python313\\Scripts\\yt-dlp.exe';
                    
                    const process = spawn(ytDlpPath, args, {
                        stdio: ['pipe', 'pipe', 'pipe']
                    });

                    let stdout = '';
                    let stderr = '';

                    process.stdout.on('data', (data) => {
                        stdout += data.toString();
                    });

                    process.stderr.on('data', (data) => {
                        stderr += data.toString();
                    });

                    process.on('close', (code) => {
                        if (code === 0) {
                            try {
                                resolve(JSON.parse(stdout));
                            } catch (e) {
                                resolve(stdout);
                            }
                        } else {
                            reject(new Error(`yt-dlp failed with code ${code}: ${stderr}`));
                        }
                    });

                    process.on('error', (error) => {
                        reject(new Error(`Failed to start yt-dlp: ${error.message}`));
                    });
                });
            }

            const args = [
                '--dump-single-json',
                '--no-check-certificate',
                '--no-warnings',
                '--prefer-free-formats',
                '--user-agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/91.0.4472.124 Safari/537.36',
                url
            ];

            const output = await executeYtDlp(args);

            // Parse available formats to find unique resolutions
            const formats = output.formats || [];
            const qualities = new Set();
            
            formats.forEach(f => {
                if (f.height) qualities.add(f.height);
            });

            // Sort resolutions high to low (e.g., [1080, 720, 480])
            const sortedQualities = Array.from(qualities).sort((a, b) => b - a);

            res.json({
                title: output.title,
                thumbnail: output.thumbnail,
                uploader: output.uploader,
                platform: output.extractor_key,
                qualities: sortedQualities
            });
        }
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Failed to fetch video.' });
    }
});

// --- ENDPOINT: Download ---
app.get('/download', async (req, res) => {
    const { url, directUrl } = req.query;

    if (IS_PRODUCTION && directUrl) {
        // In production, we just redirect the user to the pre-calculated link
        // because Vercel can't proxy large files easily.
        return res.redirect(directUrl);
    }

    // LOCAL MODE: Stream it (Your existing stream logic)
    const { quality, type } = req.query; 

    if (!url) return res.status(400).send('URL required');

    // Set Filename
    const ext = type === 'audio' ? 'mp3' : 'mp4';
    res.header('Content-Disposition', `attachment; filename="vidfetch_download.${ext}"`);

    // Define Format Logic
    let formatFlag;
    if (type === 'audio') {
        formatFlag = 'bestaudio/best';
    } else {
        formatFlag = `bestvideo[height<=${quality}]+bestaudio/best[height<=${quality}]/best`;
    }

    try {
        const { spawn } = require('child_process');
        const ytDlpPath = 'C:\\Users\\Rick Sanchez\\AppData\\Roaming\\Python\\Python313\\Scripts\\yt-dlp.exe';
        
        const args = [
            '-o', '-',
            '--format', formatFlag,
            '--no-check-certificate',
            url
        ];

        const subprocess = spawn(ytDlpPath, args, {
            stdio: ['pipe', 'pipe', 'pipe']
        });

        // Pipe the output directly to the user's browser
        subprocess.stdout.pipe(res);
        subprocess.stderr.on('data', (data) => {
            console.log(`Progress: ${data.toString()}`);
        });

        subprocess.on('error', (error) => {
            console.error('Stream Error:', error);
            if (!res.headersSent) res.status(500).send('Download failed');
        });

    } catch (error) {
        console.error('Stream Error:', error);
        if (!res.headersSent) res.status(500).send('Download failed');
    }
});

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT} in ${IS_PRODUCTION ? 'Production' : 'Local'} mode.`);
});
