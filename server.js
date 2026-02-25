const express = require('express');
const cors = require('cors');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

// Initialize App
const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('.'));

// --- 1. CONFIG ---
const YTDLP_PATH = path.join(__dirname, 'yt-dlp.exe');
const DOWNLOADS_DIR = path.join(__dirname, 'downloads');

// Create downloads directory if it doesn't exist
if (!fs.existsSync(DOWNLOADS_DIR)) {
    fs.mkdirSync(DOWNLOADS_DIR, { recursive: true });
}

// --- 2. HELPER: Run yt-dlp ---
function runYtDlp(args) {
    return new Promise((resolve, reject) => {
        const process = spawn(YTDLP_PATH, args, {
            cwd: DOWNLOADS_DIR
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
                resolve(stdout);
            } else {
                reject(new Error(stderr || `yt-dlp exited with code ${code}`));
            }
        });
    });
}

// --- 3. API ENDPOINTS ---

// Root route to confirm server is running
app.get('/', (req, res) => {
    res.send('Vidfetch Local Server is Running! No restrictions.');
});

// Get video info using local yt-dlp
app.post('/api/info', async (req, res) => {
    const { url } = req.body;
    if (!url) return res.status(400).json({ error: 'URL required' });

    try {
        console.log('Fetching video info for:', url);

        const output = await runYtDlp([
            '--dump-json',
            '--no-check-certificates',
            '--no-warnings',
            url
        ]);

        const videoInfo = JSON.parse(output);
        
        // Extract available formats
        const formats = videoInfo.formats || [];
        const videoFormats = formats.filter(f => f.vcodec !== 'none' && f.acodec !== 'none');
        const audioFormats = formats.filter(f => f.vcodec === 'none' && f.acodec !== 'none');
        
        const qualities = [...new Set(videoFormats.map(f => f.height).filter(h => h))].sort((a, b) => b - a);

        res.json({
            title: videoInfo.title,
            thumbnail: videoInfo.thumbnail,
            uploader: videoInfo.uploader,
            platform: videoInfo.extractor,
            duration: videoInfo.duration,
            qualities: qualities.length > 0 ? qualities : [720, 480, 360],
            formats: videoFormats.map(f => ({
                formatId: f.format_id,
                quality: f.height,
                ext: f.ext,
                filesize: f.filesize || f.filesize_approx
            })),
            audioFormats: audioFormats.map(f => ({
                formatId: f.format_id,
                ext: f.ext,
                abr: f.abr
            })),
            webpageUrl: videoInfo.webpage_url || url
        });

    } catch (error) {
        console.error('Error fetching video info:', error.message);
        res.status(500).json({ error: 'Failed to fetch video info: ' + error.message });
    }
});

// Download video using local yt-dlp (streams directly to client)
app.get('/api/download', async (req, res) => {
    const { url, formatId, quality, audioOnly } = req.query;
    if (!url) return res.status(400).json({ error: 'URL required' });

    try {
        console.log('Starting download for:', url, 'Format:', formatId || quality || 'best');

        // First get video info for filename
        const infoOutput = await runYtDlp([
            '--print', '%(title)s',
            '--no-check-certificates',
            url
        ]);
        const title = infoOutput.trim().replace(/[^a-zA-Z0-9\s-_]/g, '');
        const ext = audioOnly === 'true' ? 'mp3' : 'mp4';
        const filename = `${title}.${ext}`;

        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.setHeader('Content-Type', audioOnly === 'true' ? 'audio/mpeg' : 'video/mp4');

        // Build yt-dlp arguments
        const args = [
            '-o', '-',  // Output to stdout
            '--no-check-certificates',
            '--no-warnings',
            '--no-playlist'
        ];

        if (audioOnly === 'true') {
            args.push('-x', '--audio-format', 'mp3', '--audio-quality', '0');
        } else if (formatId && formatId !== 'best') {
            // Use specific format ID from yt-dlp
            args.push('-f', formatId);
        } else if (quality && quality !== 'best') {
            // Try to get specific quality with both video and audio
            args.push('-f', `bestvideo[height=${quality}]+bestaudio/bestvideo[height<=${quality}]+bestaudio/best[height<=${quality}]/best`);
            args.push('--merge-output-format', 'mp4');
        } else {
            // Get best quality available
            args.push('-f', 'bestvideo[height>=1080]+bestaudio/bestvideo[height>=720]+bestaudio/bestvideo+bestaudio/best');
            args.push('--merge-output-format', 'mp4');
        }

        args.push(url);

        console.log('Running yt-dlp with args:', args.join(' '));

        const ytDlpProcess = spawn(YTDLP_PATH, args);
        
        ytDlpProcess.stdout.pipe(res);
        
        ytDlpProcess.stderr.on('data', (data) => {
            console.log('yt-dlp:', data.toString());
        });
        
        ytDlpProcess.on('error', (error) => {
            console.error('yt-dlp error:', error);
            if (!res.headersSent) {
                res.status(500).json({ error: 'Download failed: ' + error.message });
            }
        });

        req.on('close', () => {
            ytDlpProcess.kill();
        });

    } catch (error) {
        console.error('Download error:', error.message);
        if (!res.headersSent) {
            res.status(500).json({ error: 'Download failed: ' + error.message });
        }
    }
});

// Legacy download endpoint for compatibility
app.get('/download', (req, res) => {
    const { directUrl, url, formatId, quality, audioOnly } = req.query;
    
    // If directUrl is provided (old behavior), redirect to it
    if (directUrl) {
        return res.redirect(directUrl);
    }
    
    // Otherwise use the new local download
    if (url) {
        return res.redirect(`/api/download?url=${encodeURIComponent(url)}&formatId=${formatId || ''}&quality=${quality || ''}&audioOnly=${audioOnly || ''}`);
    }
    
    res.status(400).send("URL parameter required");
});

// --- 4. EXPORT FOR VERCEL ---
module.exports = app;

// --- 5. LISTEN FOR LOCAL ---
if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`✅ Vidfetch Local Server running at http://localhost:${PORT}`);
        console.log(`📁 Downloads directory: ${DOWNLOADS_DIR}`);
        console.log(`🔧 yt-dlp path: ${YTDLP_PATH}`);
        console.log('🎵 No restrictions - pure local downloads enabled!');
    });
}
