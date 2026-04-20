# Sidestuff OTP Service

Minimal Express service whose only job is relaying OTP emails over SMTP. Deploy on EC2; Vercel's Next.js app calls it to send the generated code.

## Responsibilities

- **This service**: send the OTP email via SMTP.
- **Next.js app**: generate OTP, store in Prisma, verify OTP.

## Setup

```bash
cd otp-service
npm install
cp .env.example .env
# fill in SMTP creds + API_KEY
npm run dev
```

Health check: `GET /health` → `{ "status": "ok" }`.

## API

### POST `/send-otp`

Headers:
- `x-api-key: <API_KEY>`
- `content-type: application/json`

Body:
```json
{ "email": "user@example.com", "otp": "123456" }
```

Response: `{ "success": true }` or `{ "error": "..." }`.

## Gmail SMTP

Use an **App Password** (Google Account → Security → 2-Step Verification → App passwords). Plain account passwords will not work.

```
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=you@gmail.com
SMTP_PASS=<16-char app password>
```

## EC2 deploy (quick path)

1. Launch Ubuntu 22.04 instance. Security group: inbound TCP 443 (and 22 for SSH). Keep 4000 closed to the internet — put Nginx in front.
2. SSH in and install Node + PM2:
   ```bash
   curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
   sudo apt-get install -y nodejs nginx
   sudo npm install -g pm2
   ```
3. Copy this folder to the instance, then:
   ```bash
   cd otp-service
   npm ci --omit=dev
   cp .env.example .env && nano .env     # fill in values
   pm2 start ecosystem.config.js
   pm2 save && pm2 startup
   ```
4. Nginx reverse proxy (`/etc/nginx/sites-available/otp`):
   ```nginx
   server {
     listen 80;
     server_name otp.yourdomain.com;
     location / {
       proxy_pass http://127.0.0.1:4000;
       proxy_set_header Host $host;
       proxy_set_header X-Real-IP $remote_addr;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_set_header X-Forwarded-Proto $scheme;
     }
   }
   ```
   ```bash
   sudo ln -s /etc/nginx/sites-available/otp /etc/nginx/sites-enabled/
   sudo nginx -t && sudo systemctl reload nginx
   sudo snap install --classic certbot
   sudo certbot --nginx -d otp.yourdomain.com
   ```

## Wire Next.js to this service

In `company-site/pages/api/waitlist/send-otp.ts`, replace the `transporter.sendMail(...)` block with:

```ts
const resp = await fetch(`${process.env.OTP_SERVICE_URL}/send-otp`, {
  method: "POST",
  headers: {
    "content-type": "application/json",
    "x-api-key": process.env.OTP_SERVICE_API_KEY!,
  },
  body: JSON.stringify({ email, otp }),
});
if (!resp.ok) {
  const data = await resp.json().catch(() => ({}));
  throw new Error(data.error || "OTP service failed");
}
```

Add to Vercel env:
- `OTP_SERVICE_URL=https://otp.yourdomain.com`
- `OTP_SERVICE_API_KEY=<same value as API_KEY on EC2>`
# otp-service
