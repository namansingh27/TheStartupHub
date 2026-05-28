# 🛡️ Rate Limiting & Security Setup Guide

This guide explains how to configure production-grade rate limiting and abuse protection for StartupHub.

---

## 📋 **What Was Implemented**

### ✅ **Rate Limiting**
- **Upstash Redis-based** distributed rate limiting (works on Vercel serverless)
- **Endpoint-specific limits**:
  - `/api/ai-match` → 5 requests/hour
  - `/api/cover-letter` → 10 requests/hour
  - `/api/find-contact` → 3 requests/hour
  - `/api/contact-finder` → 3 requests/hour
- **IP-based tracking** for unauthenticated users
- **Graceful degradation** — if Redis fails, app continues to work

### ✅ **Bot Protection**
- Blocks requests with empty user-agents
- Blocks common scraping tools (curl, wget, python-requests, etc.)
- Payload size validation (max 15MB per endpoint)
- Rejects oversized file uploads (max 10MB PDFs)

### ✅ **Input Validation**
- PDF file size limits (10MB)
- Text input length limits (5000 characters)
- Required field validation
- Content-type validation

### ✅ **Timeout Protection**
- All AI API calls wrapped with timeouts
- Prevents hung requests from consuming resources
- Returns clean 504 Gateway Timeout errors

### ✅ **Error Handling**
- Clean JSON error responses
- User-friendly error messages (no stack traces)
- Detailed server-side logging
- Specific HTTP status codes (400, 429, 500, 503, 504)

---

## 🚀 **Setup Instructions**

### **Step 1: Create Upstash Redis Database**

1. Go to [https://console.upstash.com/](https://console.upstash.com/)
2. Sign up or log in
3. Click **"Create Database"**
4. Configure:
   - **Name**: `startuphub-ratelimit`
   - **Type**: Regional (faster) or Global (more reliable)
   - **Region**: Choose closest to your users (e.g., `us-east-1`)
   - **Plan**: Free tier (10,000 requests/day)
5. Click **Create**

### **Step 2: Get REST API Credentials**

⚠️ **IMPORTANT**: You need the **REST API** credentials, NOT the native Redis credentials.

1. Click on your new database
2. Navigate to the **"REST API"** tab (NOT "Details")
3. Copy these two values:
   - `UPSTASH_REDIS_REST_URL` (looks like `https://xxxxx.upstash.io`)
   - `UPSTASH_REDIS_REST_TOKEN` (long alphanumeric string)

### **Step 3: Add to Local Environment**

Update your `.env` or `.env.local` file:

```bash
# Add these two lines:
UPSTASH_REDIS_REST_URL=https://your-actual-url.upstash.io
UPSTASH_REDIS_REST_TOKEN=your-actual-token-here
```

### **Step 4: Add to Vercel**

For production deployment:

1. Go to [Vercel Dashboard](https://vercel.com/dashboard)
2. Select your **StartupHub** project
3. Go to **Settings** → **Environment Variables**
4. Add these variables for **Production**, **Preview**, and **Development**:

| Variable Name | Value | Environment |
|--------------|-------|-------------|
| `UPSTASH_REDIS_REST_URL` | `https://xxxxx.upstash.io` | Production, Preview, Development |
| `UPSTASH_REDIS_REST_TOKEN` | `your-token-here` | Production, Preview, Development |

5. Click **Save**
6. Redeploy your app

---

## 🧪 **Testing Rate Limiting**

### **Test Locally**

1. Start your dev server:
   ```bash
   npm run dev
   ```

2. Make 6 requests to `/api/ai-match` within an hour:
   ```bash
   # Request 1-5 should succeed
   curl -X POST http://localhost:3000/api/ai-match \
     -F "text=I am a software engineer"
   
   # Request 6 should return 429
   curl -X POST http://localhost:3000/api/ai-match \
     -F "text=I am a software engineer"
   ```

3. Expected response on 6th request:
   ```json
   {
     "error": "Rate limit exceeded for AI Job Matching. You can make 5 requests per hour. Try again in 58 minutes.",
     "limit": 5,
     "remaining": 0,
     "resetAt": 1234567890000
   }
   ```

### **Test Bot Protection**

```bash
# Should be blocked (empty user-agent)
curl -X POST http://localhost:3000/api/ai-match \
  -H "User-Agent: " \
  -F "text=test"

# Should be blocked (bot user-agent)
curl -X POST http://localhost:3000/api/ai-match \
  -H "User-Agent: python-requests/2.28.0" \
  -F "text=test"
```

Expected response:
```json
{
  "error": "Request blocked"
}
```

### **Test File Size Limits**

```bash
# Create a 20MB file (should be rejected)
dd if=/dev/zero of=large.pdf bs=1M count=20

curl -X POST http://localhost:3000/api/cover-letter \
  -F "pdf=@large.pdf" \
  -F "title=Engineer" \
  -F "company_name=Acme"
```

Expected response:
```json
{
  "error": "PDF file too large. Maximum size is 10MB."
}
```

---

## 📊 **Monitoring Rate Limits**

### **View Redis Metrics**

1. Go to [Upstash Console](https://console.upstash.com/)
2. Click on your database
3. Navigate to **"Metrics"** tab
4. View:
   - Total commands executed
   - Storage used
   - Request latency
   - Daily request count

### **Check Server Logs**

Rate limit violations are logged:

```bash
# Vercel logs (production)
vercel logs

# Local logs (development)
# Watch your terminal for lines like:
[RateLimit:ai-match] Rate limit exceeded for 192.168.1.100 — 5 requests/1 h — resets in 45m
```

### **Set Up Alerts**

Add monitoring to `lib/ratelimit.js`:

```javascript
// After line 193, add:
if (!success && process.env.NODE_ENV === 'production') {
  // Send to Sentry, DataDog, etc.
  console.error('[ALERT] Rate limit violation:', {
    endpoint,
    ip,
    timestamp: new Date().toISOString()
  })
}
```

---

## 🔧 **Customizing Rate Limits**

Edit `lib/ratelimit.js` to adjust limits:

```javascript
const RATE_LIMIT_CONFIGS = {
  'ai-match': {
    limit: 10,        // ← Change this (requests per window)
    window: '1 h',    // ← Or this ('1 h', '30 m', '1 d', etc.)
    name: 'AI Job Matching',
    costUSD: 0.05,
  },
  // ... other endpoints
}
```

Supported time windows:
- `'10 s'` — 10 seconds
- `'1 m'` — 1 minute
- `'5 m'` — 5 minutes
- `'1 h'` — 1 hour
- `'1 d'` — 1 day

---

## 🐛 **Troubleshooting**

### **Issue: Rate limiting not working**

**Symptom**: Can make unlimited requests without hitting rate limits

**Solutions**:
1. Check Upstash credentials are set correctly:
   ```bash
   echo $UPSTASH_REDIS_REST_URL
   echo $UPSTASH_REDIS_REST_TOKEN
   ```

2. Check server logs for Redis connection errors:
   ```
   [RateLimit] Upstash credentials missing — rate limiting disabled
   ```

3. Verify you're using **REST API** credentials, not native Redis credentials

4. Test Redis connection manually:
   ```bash
   curl https://your-url.upstash.io/ping \
     -H "Authorization: Bearer your-token"
   ```
   Expected response: `PONG`

### **Issue: All requests blocked with "Request blocked"**

**Symptom**: Every request returns 429 or "Request blocked"

**Solutions**:
1. Check your browser's user-agent isn't being blocked
2. Temporarily disable bot protection to debug:
   ```javascript
   // In lib/ratelimit.js, comment out:
   // const botCheck = isSuspiciousUserAgent(request)
   ```

3. Clear Redis rate limit keys:
   ```bash
   # In Upstash Console > CLI
   KEYS ratelimit:*
   DEL ratelimit:ai-match:192.168.1.100
   ```

### **Issue: "Redis unavailable" warnings in logs**

**Symptom**: Rate limiting works intermittently

**Solutions**:
1. This is **expected behavior** — the app fails open (allows requests) when Redis is down
2. Check Upstash status: [status.upstash.com](https://status.upstash.com/)
3. Consider upgrading from free tier if hitting quota limits
4. Monitor Upstash metrics for high latency or errors

### **Issue: Rate limits reset immediately**

**Symptom**: Can make 5 requests, then immediately 5 more

**Solutions**:
1. Check server time is correct:
   ```bash
   date
   ```

2. Verify sliding window is configured (not fixed window):
   ```javascript
   // Should be:
   limiter: Ratelimit.slidingWindow(5, '1 h')
   // NOT:
   limiter: Ratelimit.fixedWindow(5, '1 h')
   ```

---

## 📈 **Upgrading Upstash (Optional)**

Free tier limits:
- 10,000 commands/day
- 256 MB storage
- 1 database

If you exceed these:

1. Go to [Upstash Console](https://console.upstash.com/)
2. Select your database
3. Click **"Upgrade"**
4. Choose **Pay-as-you-go** ($0.20 per 100K commands)

Estimated costs for StartupHub:
- 1,000 users/day × 3 requests each = 3,000 commands/day
- Monthly cost: ~$18

---

## 🔐 **Security Best Practices**

### ✅ **Do:**
- Keep Upstash tokens in environment variables (never commit to git)
- Monitor rate limit violations for suspicious activity
- Adjust limits based on actual usage patterns
- Use HTTPS in production (Vercel does this automatically)
- Enable Upstash TLS (on by default)

### ❌ **Don't:**
- Don't use the same Upstash database for production and development
- Don't share Upstash tokens (create separate databases for team members)
- Don't disable rate limiting in production
- Don't use fixed windows (use sliding windows for smoother limits)

---

## 📚 **Additional Resources**

- [Upstash Documentation](https://docs.upstash.com/)
- [Ratelimit SDK Docs](https://github.com/upstash/ratelimit)
- [Vercel Environment Variables](https://vercel.com/docs/concepts/projects/environment-variables)
- [Next.js API Routes](https://nextjs.org/docs/api-routes/introduction)

---

## 🆘 **Support**

If you encounter issues:

1. Check the troubleshooting section above
2. Review server logs for error messages
3. Test with `curl` to isolate frontend vs. backend issues
4. Create an issue on GitHub with:
   - Error message (redact tokens!)
   - Steps to reproduce
   - Environment (local vs. production)
