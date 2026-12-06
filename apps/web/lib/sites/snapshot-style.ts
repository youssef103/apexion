export function publicSiteCss(): string {
  return `
:root{color-scheme:light;--app-background:#f7f7f5;--app-foreground:#18181b;--app-card:#fff;--app-border:rgb(24 24 27 / .1);--app-muted:#71717a}
.site-body{margin:0;background:var(--app-background);color:var(--app-foreground);font-family:ui-sans-serif,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;line-height:1.6;-webkit-font-smoothing:antialiased}
.site-shell,.site-shell *,.site-shell *::before,.site-shell *::after{box-sizing:border-box}
.site-content img,.site-content video{display:inline-block;vertical-align:top;max-width:100%;height:auto}
.site-content button,.site-content input,.site-content select,.site-content textarea{font:inherit;letter-spacing:inherit}
.site-content figure,.site-content blockquote{margin:0}
.site-shell{max-width:960px;margin:0 auto;padding:clamp(24px,6vw,72px) 20px}
.site-content{background:var(--app-card);border:1px solid var(--app-border);border-radius:24px;box-shadow:0 12px 40px rgb(24 24 27 / .08);padding:clamp(24px,5vw,64px)}
.site-content h1{font-size:clamp(2rem,5vw,3.75rem);line-height:1.05;letter-spacing:-.045em;margin:0 0 24px;font-weight:650}
.site-content h2{font-size:clamp(1.35rem,3vw,2rem);line-height:1.15;letter-spacing:-.03em;margin:40px 0 14px;font-weight:600}
.site-content h3{font-size:1.1rem;line-height:1.25;margin:28px 0 10px;font-weight:600}
.site-content p{margin:0 0 18px;max-width:70ch;color:#52525b;color:color-mix(in srgb,currentColor 80%,transparent)}
.site-content hr{border:0;border-top:1px solid #e4e4e7;margin:36px 0}
.site-content a{color:#2563eb;text-decoration:underline;text-underline-offset:3px}
.site-content .button{display:inline-flex;border:0;margin:0;cursor:pointer;line-height:1.6;align-items:center;justify-content:center;min-height:42px;background:#18181b;color:#fff;border-radius:12px;padding:10px 18px;text-decoration:none;font-weight:600;box-shadow:0 4px 12px rgb(24 24 27 / .14);transition:transform .15s ease,box-shadow .15s ease}
.site-content .button:hover{transform:translateY(-1px);box-shadow:0 7px 18px rgb(24 24 27 / .18)}
.site-content label{display:block;margin:0 0 18px;font-size:.9rem;font-weight:600}
.site-content input,.site-content select,.site-content textarea{display:block;width:100%;box-sizing:border-box;margin:7px 0 0;padding:11px 13px;border:1px solid #d4d4d8;border-radius:12px;background:#fff;color:#18181b;font:inherit;outline:none}
.site-content input::placeholder,.site-content textarea::placeholder{color:#a1a1aa;opacity:1}
.site-content input:focus,.site-content select:focus,.site-content textarea:focus{border-color:#18181b;box-shadow:0 0 0 3px rgb(24 24 27 / .12)}
.site-content .status{margin-top:18px;font-weight:600}
.site-content .countdown{font-size:1.25rem;font-weight:600;font-variant-numeric:tabular-nums;padding:14px 0}
.site-content .countdown-simple{font-size:1rem;letter-spacing:.04em;color:var(--brand-color-1,#4f46e5)}
.site-content .countdown-progress{display:inline-block;border:2px solid var(--brand-color-2,#10b981);border-radius:999px;padding:10px 18px}
.site-content .countdown-ring{display:inline-flex;align-items:center;justify-content:center;width:140px;height:140px;border:6px solid var(--brand-color-1,#e11d48);border-radius:50%;text-align:center;font-size:1rem}
.site-content .brand-logo{display:block;max-height:64px;max-width:220px;margin:0 0 28px;border-radius:12px}
.site-content .site-section{margin:0 0 8px;border-radius:16px}
.site-content .site-section.is-styled{padding-inline:clamp(16px,3vw,32px)}
.site-content .site-columns{display:grid;grid-template-columns:repeat(var(--cols,1),minmax(0,1fr));gap:var(--gap,24px)}
.site-content .site-column{min-width:0}
.site-content .testimonial{margin:0 0 24px;color:#27272a}
.site-content .testimonial blockquote{margin:0 0 14px;padding:0}
.site-content .testimonial blockquote p{margin:0;max-width:60ch;font-size:1.25rem;line-height:1.5;color:inherit}
.site-content .testimonial figcaption{display:flex;align-items:center;gap:12px;font-size:.9rem;color:#52525b;color:color-mix(in srgb,currentColor 80%,transparent)}
.site-content .testimonial figcaption>span{display:flex;flex-direction:column;line-height:1.3}
.site-content .testimonial-avatar{width:44px;height:44px;border-radius:50%;object-fit:cover}
.site-content .testimonial-role{color:#71717a;color:color-mix(in srgb,currentColor 70%,transparent)}
.site-content .faq{margin:0 0 24px;border-bottom:1px solid #e4e4e7;color:#27272a}
.site-content .faq details{border-top:1px solid #e4e4e7;padding:14px 0}
.site-content .faq summary{cursor:pointer;font-weight:600;border-radius:6px}
.site-content .faq summary:focus-visible{outline:2px solid #18181b;outline-offset:3px}
.site-content .faq details p{margin:10px 0 0}
.site-content .logos{margin:0 0 24px}
.site-content .logos-caption{margin:0 0 12px;font-size:.85rem;color:#71717a;color:color-mix(in srgb,currentColor 70%,transparent)}
.site-content .logos ul{display:flex;flex-wrap:wrap;align-items:center;gap:20px 36px;margin:0;padding:0;list-style:none}
.site-content .logos img{display:block;height:36px;width:auto;max-width:140px;object-fit:contain}
.site-column>:last-child{margin-bottom:0}
@media (max-width:820px){.site-content .site-columns{grid-template-columns:repeat(min(var(--cols,1),2),minmax(0,1fr))}}
@media (max-width:640px){.site-content .site-columns{grid-template-columns:minmax(0,1fr)}}
@media (max-width:640px){.site-shell{padding:12px}.site-content{border-radius:18px;padding:24px 20px}.site-content h1{font-size:2.35rem}}
@media (prefers-reduced-motion:reduce){.site-content .button{transition:none}.site-content .button:hover{transform:none}}
`;
}
