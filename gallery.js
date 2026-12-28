// Galería privada: pide la lista a la extensión y la muestra en este navegador.
(() => {
  const AD_VIDEOS = 5;
  const AD_IMAGES = 10;
  const DOWNLOAD_CLICKS = 4;
  const $ = (id) => document.getElementById(id);
  let connected = false;
  let config = {};
  let signature = "";
  let countdown = null;

  const ask = (action, url) => window.postMessage({ source: "mediascope-page", action, url }, location.origin);

  function load(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* sin almacenamiento */ }
  }

  function button(label, className, onClick) {
    const node = document.createElement("button");
    node.type = "button";
    node.textContent = label;
    node.className = className;
    node.addEventListener("click", onClick);
    return node;
  }

  function card(item) {
    const preview = document.createElement("div");
    preview.className = "preview";
    const media = document.createElement(item.kind === "image" ? "img" : item.kind === "audio" ? "audio" : "video");
    if (item.kind === "image") {
      media.alt = item.title;
      media.referrerPolicy = "no-referrer";
    } else {
      media.controls = true;
      media.preload = "metadata";
      if (item.kind === "video" && item.thumbnail) media.poster = item.thumbnail;
    }
    media.addEventListener("error", () => {
      preview.textContent = "This link expired or can't be viewed outside its site.";
    });
    media.src = item.url;
    preview.append(media);

    const title = document.createElement("h2");
    title.textContent = title.title = item.title;

    const actions = document.createElement("div");
    actions.className = "actions";
    actions.append(
      button("Download", "primary", () => {
      countDownload();
      ask("download", item.url);
    }),
      button("Delete", "", () => ask("remove", item.url))
    );

    const article = document.createElement("article");
    article.append(preview, title, actions);
    return article;
  }

  // Anuncio central: 5 videos, 10 imágenes, o videos e imágenes juntos.
  function checkNewItems(items) {
    const counted = load("ms_counted", []);
    const fresh = items.filter(item => item.url && !counted.includes(item.url));

    if (fresh.length) {
      const pending = load("ms_pending", { video: 0, image: 0 });

      fresh.forEach(item => {
        if (item.kind in pending) pending[item.kind] += 1;
      });

      if (
        pending.video >= AD_VIDEOS ||
        pending.image >= AD_IMAGES ||
        (pending.video > 0 && pending.image > 0)
      ) {
        pending.video = 0;
        pending.image = 0;
        save("ms_adDue", true);
      }

      save("ms_pending", pending);
      save("ms_counted", counted.concat(fresh.map(item => item.url)).slice(-500));
    }

    if (load("ms_adDue", false)) showAd();
  }

  // Cada 4 clics en "Download" se abre el enlace del anunciante.
  function countDownload() {
    const clicks = load("ms_downloads", 0) + 1;
    save("ms_downloads", clicks % DOWNLOAD_CLICKS);

    const url = config.download?.url || "";

    // Debe abrirse dentro del clic para que Chrome no lo bloquee.
    if (clicks < DOWNLOAD_CLICKS) return;

    if (/^https:\/\//i.test(url)) {
      window.open(url, "_blank", "noopener,noreferrer");
    } else {
      // Sin enlace directo: se muestra el anuncio en el modal central.
      save("ms_adDue", true);
      showAd();
    }
  }

  function render(items) {
    $("status").textContent = items.length ? `${items.length} saved` : "Nothing here yet. Use “Send to gallery” in the extension.";
    $("clear").hidden = !items.length;
    const next = items.map((item) => item.url).join("\n");
    if (next !== signature) {
      signature = next;
      $("grid").replaceChildren(...items.map(card));
    }
    checkNewItems(items);
  }

  // ---------- Anuncios ----------
  const AD_WAIT_SECONDS = 5;

  function setLink(link, ad) {
    link.hidden = !/^https:\/\//i.test(ad.url || "");
    link.textContent = ad.cta || "Learn more";
    if (!link.hidden) link.href = ad.url;
  }

  // Bloquea (o libera) todo lo que hay detrás del modal.
  function lockPage(locked) {
    document.querySelectorAll("body > header, body > main, body > .side-ad")
      .forEach(node => { node.inert = locked; });
    document.body.style.overflow = locked ? "hidden" : "";
  }

  function closeAd() {
    clearInterval(countdown);
    countdown = null;
    $("juicy-interstitial").hidden = true;
    $("juicy-interstitial-slot").replaceChildren();
    lockPage(false);
    save("ms_adDue", false);
  }

  function fitAd() {
    const modal = $("juicy-interstitial");
    const slot = $("juicy-interstitial-slot");
    const box = slot?.firstElementChild;
    const ad = config.juicy;
    if (!box || modal.hidden) return;

    const panel = modal.querySelector(".interstitial-content");
    panel.style.width = `min(${ad.width + 32}px, 100%)`;
    panel.style.maxHeight = "100%";
    panel.style.overflow = "auto";

    const scale = Math.min(1, slot.clientWidth / ad.width);
    box.style.transform = `scale(${scale})`;
    slot.style.height = `${ad.height * scale}px`;
    slot.style.overflow = "hidden";
  }

  window.addEventListener("resize", fitAd);

  // Modal central con la zona de JuicyAds. Solo se cierra tocando el botón.
  function showAd() {
    const ad = config.juicy;
    const modal = $("juicy-interstitial");
    if (!ad?.zone || !modal || !modal.hidden) return;

    const zone = document.createElement("ins");
    zone.id = ad.zone;
    zone.dataset.width = ad.width;
    zone.dataset.height = ad.height;
    // Caja del tamaño real del anuncio; se reduce si la pantalla es más pequeña.
    const box = document.createElement("div");
    box.style.cssText = `width:${ad.width}px;height:${ad.height}px;transform-origin:top left`;
    box.append(zone);
    $("juicy-interstitial-slot").replaceChildren(box);

    modal.hidden = false;
    fitAd();
    lockPage(true);
    (window.adsbyjuicy = window.adsbyjuicy || []).push({ adzone: Number(ad.zone) });

    const close = $("interstitial-close");
    let left = AD_WAIT_SECONDS;
    close.disabled = true;
    close.textContent = `Continue in ${left}`;
    countdown = setInterval(() => {
      left -= 1;
      close.textContent = left > 0 ? `Continue in ${left}` : "Continue ✕";
      if (left <= 0) {
        clearInterval(countdown);
        close.disabled = false;
      }
    }, 1000);
  }

  $("interstitial-close").addEventListener("click", closeAd);
  $("clear").addEventListener("click", () => {
    if (confirm("Delete everything from your gallery?")) ask("clear");
  });

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.data?.source !== "mediascope-extension") return;
    connected = true;
    const { action, ok, items } = event.data;
    if (action === "changed") ask("list");
    else if (action === "download" && !ok) $("status").textContent = "Download failed";
    else if (items) render(items);
  });

(async () => {
    try { config = await (await fetch("ads.json", { cache: "no-store" })).json(); } catch { /* sin anuncios */ }
    const banner = config.banner;
    if (banner) {
      $("banner-by").textContent = banner.advertiser || "";
      $("banner-title").textContent = banner.title || "";
      $("banner-text").textContent = banner.text || "";
      setLink($("banner-link"), banner);
      $("banner").hidden = false;
    }
    ask("list");
    setTimeout(() => {
      if (!connected) $("status").textContent = "Extension not found. Enable MediaScope and reload this page (F5).";
    }, 3000);
  })();
})();
