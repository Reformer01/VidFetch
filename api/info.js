// Vercel serverless function for video info
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { url } = req.body;
  if (!url) {
    return res.status(400).json({ error: 'URL required' });
  }

  try {
    // Use a third-party API for video info (works in serverless)
    const response = await fetch(`https://noembed.com/embed?url=${encodeURIComponent(url)}`);
    const data = await response.json();
    
    if (!response.ok || data.error) {
      throw new Error('Failed to fetch video info');
    }

    // Return basic info - no quality selection but works for mobile
    res.json({
      title: data.title || 'Video Title',
      thumbnail: data.thumbnail_url || '',
      uploader: data.author_name || 'Unknown',
      platform: getPlatform(url),
      qualities: ['best'] // Simplified - no quality selection
    });

  } catch (error) {
    console.error('Info Error:', error);
    res.status(500).json({ error: 'Failed to fetch video info. ' + error.message });
  }
}

function getPlatform(url) {
  if (url.includes('youtube.com') || url.includes('youtu.be')) return 'YouTube';
  if (url.includes('tiktok.com')) return 'TikTok';
  if (url.includes('instagram.com')) return 'Instagram';
  if (url.includes('twitter.com') || url.includes('x.com')) return 'Twitter';
  return 'Unknown';
}
