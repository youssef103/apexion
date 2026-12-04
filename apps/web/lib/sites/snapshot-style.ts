export function publicSiteCss(): string {
  return `
:root{color-scheme:light;--app-background:#f7f7f5;--app-foreground:#18181b;--app-card:#fff;--app-border:rgb(24 24 27 / .1);--app-muted:#71717a}
.site-body{margin:0;background:var(--app-background);color:var(--app-foreground);font-family:ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;line-height:1.6;-webkit-font-smoothing:antialiased}
.site-shell{max-width:960px;margin:0 auto;padding:clamp(24px,6vw,72px) 20px}
.site-content{background:var(--app-card);border:1px solid var(--app-border);border-radius:24px;box-shadow:0 12px 40px rgb(24 24 27 / .08);padding:clamp(24px,5vw,64px)}
.site-content h1{font-size:clamp(2rem,5vw,3.75rem);line-height:1.05;letter-spacing:-.045em;margin:0 0 24px;font-weight:650}
.site-content h2{font-size:clamp(1.35rem,3vw,2rem);line-height:1.15;letter-spacing:-.03em;margin:40px 0 14px;font-weight:600}
.site-content h3{font-size:1.1rem;line-height:1.25;margin:28px 0 10px;font-weight:600}
.site-content p{margin:0 0 18px;max-width:70ch;color:#52525b}
.site-content hr{border:0;border-top:1px solid #e4e4e7;margin:36px 0}
.site-content a{color:#2563eb;text-underline-offset:3px}
.site-content .button{display:inline-flex;align-items:center;justify-content:center;min-height:42px;background:#18181b;color:#fff;border-radius:12px;padding:10px 18px;text-decoration:none;font-weight:600;box-shadow:0 4px 12px rgb(24 24 27 / .14);transition:transform .15s ease,box-shadow .15s ease}
.site-content .button:hover{transform:translateY(-1px);box-shadow:0 7px 18px rgb(24 24 27 / .18)}
.site-content label{display:block;margin:0 0 18px;font-size:.9rem;font-weight:600;color:#27272a}
.site-content input,.site-content select,.site-content textarea{display:block;width:100%;box-sizing:border-box;margin-top:7px;padding:11px 13px;border:1px solid #d4d4d8;border-radius:12px;background:#fff;color:inherit;font:inherit;outline:none}
.site-content input:focus,.site-content select:focus,.site-content textarea:focus{border-color:#18181b;box-shadow:0 0 0 3px rgb(24 24 27 / .12)}
.site-content .status{margin-top:18px;font-weight:600;color:#27272a}
.site-content .countdown{font-size:1.25rem;font-weight:600;font-variant-numeric:tabular-nums;padding:14px 0}
.site-content .brand-logo{display:block;max-height:64px;max-width:220px;margin:0 0 28px;border-radius:12px}
@media (max-width:640px){.site-shell{padding:12px}.site-content{border-radius:18px;padding:24px 20px}.site-content h1{font-size:2.35rem}}
@media (prefers-reduced-motion:reduce){.site-content .button{transition:none}.site-content .button:hover{transform:none}}
`;
}
