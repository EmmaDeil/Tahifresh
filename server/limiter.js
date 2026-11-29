// Simple in-memory limiter per IP
export const limiter = (max, windowMs = 10 * 60 * 1000) => {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const recent = (hits.get(req.ip) || []).filter((t) => now - t < windowMs);
    if (recent.length >= max) return res.status(429).json({ error: 'Too many requests, try again later.' });
    hits.set(req.ip, [...recent, now]);
    next();
  };
};
