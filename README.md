# Adhyayaan-Internship-Hub-New

## Password recovery email

Set these values in the ignored root `.env` for local development or in `/etc/adhyayaan/app.env` for the Ubuntu deployment.

```dotenv
RESEND_API_KEY=re_your_key
MAIL_FROM="Adhyayaan <no-reply@your-verified-domain.example>"
PUBLIC_APP_ORIGIN=https://your-app.example
```

Use a Resend key with sending access and a sender address on your verified domain. Set `PUBLIC_APP_ORIGIN` to the frontend's HTTPS origin in production so reset links open the correct site. Restart the API after updating the environment. [Resend sender setup](https://resend.com/docs/knowledge-base/how-do-I-create-an-email-address-or-sender-in-resend)

The API sends at most 100 emails per UTC day, which matches Resend's free tier. Welcome emails stop once 80 have been sent that day, so password emails can still go out. If you move to a paid plan, set `MAIL_DAILY_LIMIT` to its daily allowance.

Keep click tracking off for the sender domain so the reset links open directly in the app. [Resend tracking settings](https://resend.com/blog/open-and-click-tracking)
