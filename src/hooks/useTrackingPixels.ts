// Injeta os pixels de rastreamento configurados pelo lojista e expõe os dois
// eventos que importam numa página de captação: visualização e conversão.
//
// Os scripts só entram quando há id configurado, e apenas uma vez por página.

import { useCallback, useEffect, useRef } from 'react';
import type { TrackingConfig } from '@/services/funnelApi';

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
    gtag?: (...args: unknown[]) => void;
    ttq?: { track: (event: string, data?: unknown) => void; page: () => void };
    dataLayer?: unknown[];
  }
}

function injectScript(id: string, src: string, async = true) {
  if (document.getElementById(id)) return;
  const script = document.createElement('script');
  script.id = id;
  script.async = async;
  script.src = src;
  document.head.appendChild(script);
}

function injectInline(id: string, code: string) {
  if (document.getElementById(id)) return;
  const script = document.createElement('script');
  script.id = id;
  script.innerHTML = code;
  document.head.appendChild(script);
}

export function useTrackingPixels(tracking?: TrackingConfig | null) {
  const loaded = useRef(false);

  useEffect(() => {
    if (!tracking || loaded.current) return;

    const hasAny = Boolean(
      tracking.meta_pixel_id || tracking.ga_measurement_id
      || tracking.gtm_id || tracking.tiktok_pixel_id,
    );
    if (!hasAny) return;

    loaded.current = true;

    // ---- Meta (Facebook) Pixel ----
    if (tracking.meta_pixel_id) {
      injectInline('meta-pixel', `
        !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
        n.callMethod.apply(n,arguments):n.queue.push(arguments)};
        if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];
        t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];
        s.parentNode.insertBefore(t,s)}(window,document,'script',
        'https://connect.facebook.net/en_US/fbevents.js');
        fbq('init', '${tracking.meta_pixel_id}');
      `);
    }

    // ---- Google Analytics 4 ----
    if (tracking.ga_measurement_id) {
      injectScript(
        'ga4-src',
        `https://www.googletagmanager.com/gtag/js?id=${tracking.ga_measurement_id}`,
      );
      injectInline('ga4-init', `
        window.dataLayer = window.dataLayer || [];
        function gtag(){dataLayer.push(arguments);}
        window.gtag = window.gtag || gtag;
        gtag('js', new Date());
        gtag('config', '${tracking.ga_measurement_id}');
      `);
    }

    // ---- Google Tag Manager ----
    if (tracking.gtm_id) {
      injectInline('gtm-init', `
        (function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
        new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
        j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
        'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
        })(window,document,'script','dataLayer','${tracking.gtm_id}');
      `);
    }

    // ---- TikTok Pixel ----
    if (tracking.tiktok_pixel_id) {
      injectInline('tiktok-pixel', `
        !function (w, d, t) { w.TiktokAnalyticsObject=t;
        var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances",
        "debug","on","off","once","ready","alias","group","enableCookie","disableCookie"];
        ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(
        Array.prototype.slice.call(arguments,0)))}};
        for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);
        ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)
        ttq.setAndDefer(e,ttq.methods[n]);return e};
        ttq.load=function(e,n){var r="https://analytics.tiktok.com/i18n/pixel/events.js";
        ttq._i=ttq._i||{};ttq._i[e]=[];ttq._i[e]._u=r;ttq._t=ttq._t||{};
        ttq._t[e]=+new Date;ttq._o=ttq._o||{};ttq._o[e]=n||{};
        var o=document.createElement("script");o.type="text/javascript";o.async=!0;
        o.src=r+"?sdkid="+e+"&lib="+t;var a=document.getElementsByTagName("script")[0];
        a.parentNode.insertBefore(o,a)};
        ttq.load('${tracking.tiktok_pixel_id}');
        }(window, document, 'ttq');
      `);
    }
  }, [tracking]);

  const trackView = useCallback(() => {
    if (!tracking) return;
    const event = tracking.view_event?.trim() || 'ViewContent';

    try {
      window.fbq?.('track', event);
      window.gtag?.('event', 'page_view');
      window.ttq?.page();
      window.dataLayer?.push({ event: 'funnel_view' });
    } catch (error) {
      // Bloqueador de anúncios derruba o pixel; o formulário não pode cair junto
      console.warn('Pixel de visualização não disparou:', error);
    }
  }, [tracking]);

  const trackConversion = useCallback(() => {
    if (!tracking) return;
    const event = tracking.conversion_event?.trim() || 'Lead';

    try {
      window.fbq?.('track', event);
      window.gtag?.('event', 'generate_lead');
      window.ttq?.track(event);
      window.dataLayer?.push({ event: 'funnel_conversion' });
    } catch (error) {
      console.warn('Pixel de conversão não disparou:', error);
    }
  }, [tracking]);

  return { trackView, trackConversion };
}
