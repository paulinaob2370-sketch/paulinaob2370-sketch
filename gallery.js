
(() => {
  const AD_EVERY_POINTS = 20;
  const POINTS = { image: 1, audio: 1, video: 2 };

  const $ = (id) => document.getElementById(id);

  let connected = false;
  let config = {};
  let signature = "";
  let countdown = null;
  let loadTimer = null;

  const ask = (action, url) => {
    window.postMessage({
      source: "mediascope-page",
      action,
      url
    }, location.origin);
  };

  function load(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem(key)) ?? fallback;
    } catch {
      return fallback;
    }
  }

  function save(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Almacenamiento no disponible.
    }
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

    const media = document.createElement(
      item.kind === "image"
        ? "img"
        : item.kind === "audio"
          ? "audio"
          : "video"
    );

    if (item.kind === "image") {
      media.alt = item.title || "Image";
      media.referrerPolicy = "no-referrer";
    } else {
      media.controls = true;
      media.preload = "metadata";

      if (item.kind === "video" && item.thumbnail) {
        media.poster = item.thumbnail;
      }
    }

    media.addEventListener("error", () => {
      preview.textContent =
        "This link expired or can't be viewed outside its site.";
    });

    media.src = item.url;
    preview.append(media);

    const title = document.createElement("h2");
    title.textContent = title.title = item.title || "Untitled";

    const actions = document.createElement("div");
    actions.className = "actions";

    actions.append(
      button("Download", "primary", () => ask("download", item.url)),
      button("Delete", "", () => ask("remove", item.url))
    );

    const article = document.createElement("article");
    article.append(preview, title, actions);

    return article;
  }

  // Conteo original de elementos nuevos.
  function countPoints(items) {
    const counted = load("ms_counted", []);
    let points = load("ms_points", 0);

    const fresh = items.filter(
      item => item.url && !counted.includes(item.url)
    );

    if (!fresh.length) return;

    fresh.forEach(item => {
      points += POINTS[item.kind] || 1;
    });

    if (points >= AD_EVERY_POINTS) {
      points %= AD_EVERY_POINTS;
      save("ms_adDue", true);
    }

    save("ms_points", points);

    save(
      "ms_counted",
      counted.concat(fresh.map(item => item.url)).slice(-500)
    );

    if (load("ms_adDue", false)) {
      showAd();
    }
  }

  function render(items) {
    const status = $("status");
    const clear = $("clear");
    const grid = $("grid");

    if (!status || !clear || !grid) return;

    status.textContent = items.length
      ? `${items.length} saved`
      : "Nothing here yet. Use “Send to gallery” in the extension.";

    clear.hidden = !items.length;

    const next = items.map(item => item.url).join("\n");

    if (next !== signature) {
      signature = next;
      grid.replaceChildren(...items.map(card));
    }

    countPoints(items);
  }

  // ---------- Anuncios personalizados ----------

  function setLink(link, ad) {
    if (!link) return;

    link.hidden = !/^https:\/\//i.test(ad.url || "");
    link.textContent = ad.cta || "Learn more";

    if (!link.hidden) {
      link.href = ad.url;
    } else {
      link.removeAttribute("href");
    }
  }

  function closeAd() {
    clearInterval(countdown);
    clearTimeout(loadTimer);

    countdown = null;
    loadTimer = null;

    const video = $("ad-video");
    const container = $("ad");

    if (video) {
      video.pause();
      video.removeAttribute("src");
      video.load();
    }

    if (container) {
      container.hidden = true;
    }

    save("ms_adDue", false);
  }

  function showAd() {
    const ad = config.video;
    const container = $("ad");
    const video = $("ad-video");

    if (!ad?.src || !container || !video || !container.hidden) {
      return;
    }

    const advertiser = $("ad-by");
    const closeButton = $("ad-close");
    const soundButton = $("ad-sound");

    if (advertiser) advertiser.textContent = ad.advertiser || "";

    setLink($("ad-link"), ad);

    if (closeButton) {
      closeButton.disabled = true;
      closeButton.textContent = "Loading…";
    }

    container.hidden = false;

    video.muted = true;
    video.src = ad.src;

    if (soundButton) soundButton.textContent = "Unmute";

    video.play().catch(() => {});

    loadTimer = setTimeout(closeAd, 5000);
  }

  // ---------- Eventos protegidos ----------

  const video = $("ad-video");

  if (video) {
    video.addEventListener("playing", () => {
      clearTimeout(loadTimer);

      if (countdown) return;

      let left = 3;
      const closeButton = $("ad-close");

      if (closeButton) {
        closeButton.textContent = `Close in ${left}`;
      }

      countdown = setInterval(() => {
        left -= 1;

        if (closeButton) {
          closeButton.textContent =
            left > 0 ? `Close in ${left}` : "Close ✕";
        }

        if (left <= 0) {
          clearInterval(countdown);
          countdown = null;

          if (closeButton) {
            closeButton.disabled = false;
          }
        }
      }, 1000);
    });

    video.addEventListener("error", closeAd);
  }

  const closeButton = $("ad-close");

  if (closeButton) {
    closeButton.addEventListener("click", closeAd);
  }

  const soundButton = $("ad-sound");

  if (soundButton && video) {
    soundButton.addEventListener("click", () => {
      video.muted = !video.muted;
      soundButton.textContent = video.muted ? "Unmute" : "Mute";
    });
  }

  const clearButton = $("clear");

  if (clearButton) {
    clearButton.addEventListener("click", () => {
      if (confirm("Delete everything from your gallery?")) {
        ask("clear");
      }
    });
  }

  // ---------- Comunicación con la extensión ----------

  window.addEventListener("message", (event) => {
    if (
      event.source !== window ||
      event.data?.source !== "mediascope-extension"
    ) {
      return;
    }

    connected = true;

    const { action, ok, items } = event.data;

    if (action === "changed") {
      ask("list");
    } else if (action === "download" && !ok) {
      const status = $("status");
      if (status) status.textContent = "Download failed";
    } else if (items) {
      render(items);
    }
  });

  // ---------- Inicialización ----------

  (async () => {
    try {
      const response = await fetch("ads.json", {
        cache: "no-store"
      });

      if (response.ok) {
        config = await response.json();
      }
    } catch {
      // La galería funciona aunque no exista ads.json.
    }

    const banner = config.banner;

    if (banner) {
      const bannerContainer = $("banner");

      if (bannerContainer) {
        const advertiser = $("banner-by");
        const title = $("banner-title");
        const text = $("banner-text");

        if (advertiser) advertiser.textContent = banner.advertiser || "";
        if (title) title.textContent = banner.title || "";
        if (text) text.textContent = banner.text || "";

        setLink($("banner-link"), banner);

        bannerContainer.hidden = false;
      }
    }

    ask("list");

    setTimeout(() => {
      if (!connected) {
        const status = $("status");

        if (status) {
          status.textContent =
            "Extension not found. Enable MediaScope and reload this page (F5).";
        }
      }
    }, 3000);
  })();

})();
