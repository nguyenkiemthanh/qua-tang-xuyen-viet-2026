(() => {
  "use strict";

  const TOTAL_PAGES = 10;
  const SLIDESHOW_PAGE = 8;
  const PLEDGE_STORAGE_KEY = "xv2026_next_journey_choice";

  const ALLOWED_THEMES = new Set([
    "luxury-gold",
    "romantic-rose",
    "gentleman-blue",
    "zen-nature",
    "family-heritage",
    "youth-energy",
  ]);
  const ALLOWED_FB_HOSTS = new Set([
    "facebook.com",
    "www.facebook.com",
    "m.facebook.com",
    "fb.com",
    "www.fb.com",
  ]);

  let currentPage = 1;
  let fontScale = 1;
  let audioEnabled = false;
  let audioPlaying = false;
  let toastTimer = null;

  let allSlideshowPhotos = [];
  let slideshowPhotos = [];
  let activeFilterId = "all";
  let slideIdx = 0;
  let slideshowPlaying = true;
  let slideshowTimer = null;
  let activeSlideLayer = "a";
  let slideRenderToken = 0;
  let captionFadeTimer = null;
  const preloadedImages = new Map();

  let bokehBurstFn = null;
  let currentPledgeCopyText = "";

  const els = {
    bokehCanvas: document.getElementById("bokeh-canvas"),
    overlay: document.getElementById("welcome-overlay"),
    welcomeCameo: document.getElementById("welcome-cameo"),
    openBtn: document.getElementById("open-gift-btn"),
    welcomeEyebrow: document.getElementById("welcome-eyebrow"),
    welcomeTitle: document.getElementById("welcome-title"),
    welcomeSubtitle: document.getElementById("welcome-subtitle"),
    welcomeHint: document.getElementById("welcome-hint"),
    headerOccasion: document.getElementById("header-occasion"),
    pageCounter: document.getElementById("page-counter"),
    chapterMenuBtn: document.getElementById("chapter-menu-btn"),
    chapterDrawer: document.getElementById("chapter-drawer"),
    chapterDrawerClose: document.getElementById("chapter-drawer-close"),
    chapterList: document.getElementById("chapter-list"),
    dotButtons: Array.from(document.querySelectorAll(".dot-btn")),
    pages: Array.from(document.querySelectorAll(".gift-page")),
    stage: document.getElementById("gift-stage"),
    prevBtn: document.getElementById("prev-page"),
    nextBtn: document.getElementById("next-page"),
    fontDec: document.getElementById("font-dec"),
    fontInc: document.getElementById("font-inc"),
    audioToggle: document.getElementById("audio-toggle"),
    audioVolume: document.getElementById("audio-volume"),
    closingAudioBtn: document.getElementById("closing-audio-btn"),
    bgMusic: document.getElementById("bg-music"),
    replayBtn: document.getElementById("replay-gift-btn"),
    fbBtn: document.getElementById("fb-connect-btn"),
    slideshowFilters: document.getElementById("slideshow-filters"),
    slideshowWrap: document.getElementById("memory-slideshow"),
    slideshowImgA: document.getElementById("slideshow-img-a"),
    slideshowImgB: document.getElementById("slideshow-img-b"),
    slideshowCaption: document.getElementById("slideshow-caption"),
    slideshowPrev: document.getElementById("slideshow-prev"),
    slideshowNext: document.getElementById("slideshow-next"),
    slideshowToggle: document.getElementById("slideshow-toggle"),
    slideshowCounter: document.getElementById("slideshow-counter"),
    slideshowFilmstrip: document.getElementById("slideshow-filmstrip"),
    lightbox: document.getElementById("media-lightbox"),
    lightboxClose: document.getElementById("lightbox-close"),
    lightboxPrev: document.getElementById("lightbox-prev"),
    lightboxNext: document.getElementById("lightbox-next"),
    lightboxImg: document.getElementById("lightbox-img"),
    lightboxCaption: document.getElementById("lightbox-caption"),
    lightboxCounter: document.getElementById("lightbox-counter"),
    toast: document.getElementById("status-toast"),
  };

  function prefersReducedMotion() {
    return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function showToast(message) {
    if (!els.toast || !message) return;
    els.toast.textContent = message;
    els.toast.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      els.toast.hidden = true;
    }, 3400);
  }

  function validateFacebookUrl(rawUrl) {
    if (typeof rawUrl !== "string" || !rawUrl.trim()) return "";
    try {
      const parsed = new URL(rawUrl.trim());
      if (parsed.protocol !== "https:") return "";
      if (!ALLOWED_FB_HOSTS.has(parsed.hostname.toLowerCase())) return "";
      return parsed.toString();
    } catch {
      return "";
    }
  }

  function getMonogram(name) {
    const clean = (name || "").trim();
    if (!clean) return "✦";
    const parts = clean.split(/\s+/);
    if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
    return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
  }

  function applyTheme(themeName) {
    const safeTheme = ALLOWED_THEMES.has(themeName) ? themeName : "family-heritage";
    document.body.setAttribute("data-theme", safeTheme);
  }

  function setFontScale(nextScale) {
    fontScale = Math.min(1.4, Math.max(0.85, Number(nextScale.toFixed(2))));
    document.documentElement.style.setProperty("--font-scale", String(fontScale));
  }

  function toggleChapterDrawer(forceOpen) {
    if (!els.chapterDrawer || !els.chapterMenuBtn) return;
    const nextOpen = typeof forceOpen === "boolean" ? forceOpen : els.chapterDrawer.hidden;
    els.chapterDrawer.hidden = !nextOpen;
    els.chapterMenuBtn.setAttribute("aria-expanded", String(nextOpen));
  }

  function syncChapterDrawerActive() {
    if (!els.chapterList) return;
    const items = els.chapterList.querySelectorAll(".chapter-item-btn");
    items.forEach((btn) => {
      const p = Number(btn.dataset.targetPage);
      btn.classList.toggle("is-current", p === currentPage);
    });
  }

  function stopSlideshowTimer() {
    if (slideshowTimer !== null) {
      window.clearTimeout(slideshowTimer);
      slideshowTimer = null;
    }
  }

  function preloadSlideImage(src) {
    if (!src) return Promise.resolve();
    if (preloadedImages.has(src)) return preloadedImages.get(src);
    const promise = new Promise((resolve) => {
      const img = new Image();
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        if (typeof img.decode === "function") {
          img.decode().catch(() => {}).finally(resolve);
        } else {
          resolve();
        }
      };
      img.addEventListener("load", finish, { once: true });
      img.addEventListener("error", () => {
        if (settled) return;
        settled = true;
        resolve();
      }, { once: true });
      img.src = src;
      if (img.complete) finish();
    });
    preloadedImages.set(src, promise);
    return promise;
  }

  function preloadAdjacentSlides(centerIdx) {
    const len = slideshowPhotos.length;
    if (len < 2) return;
    [1, 2, -1].forEach((offset) => {
      const idx = (((centerIdx + offset) % len) + len) % len;
      const item = slideshowPhotos[idx];
      if (item && item.src) void preloadSlideImage(item.src);
    });
  }

  function waitNextFrames() {
    return new Promise((resolve) => {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(resolve);
      });
    });
  }

  function updateSlideshowCaption(text, immediate = false) {
    if (!els.slideshowCaption) return;
    window.clearTimeout(captionFadeTimer);
    if (immediate || prefersReducedMotion()) {
      els.slideshowCaption.classList.remove("is-fading");
      els.slideshowCaption.textContent = text || "";
      return;
    }
    els.slideshowCaption.classList.add("is-fading");
    captionFadeTimer = window.setTimeout(() => {
      if (!els.slideshowCaption) return;
      els.slideshowCaption.textContent = text || "";
      els.slideshowCaption.classList.remove("is-fading");
    }, 180);
  }

  function syncFilmstripActive() {
    if (!els.slideshowFilmstrip) return;
    const thumbs = els.slideshowFilmstrip.querySelectorAll(".filmstrip-thumb");
    thumbs.forEach((btn, idx) => {
      const active = idx === slideIdx;
      btn.classList.toggle("is-active", active);
      if (active && currentPage === SLIDESHOW_PAGE) {
        btn.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
      }
    });
  }

  function renderFilmstrip() {
    if (!els.slideshowFilmstrip) return;
    els.slideshowFilmstrip.textContent = "";
    slideshowPhotos.forEach((photo, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "filmstrip-thumb";
      btn.setAttribute("aria-label", `Chuyển tới ảnh ${idx + 1}`);
      const img = document.createElement("img");
      img.src = photo.src;
      img.alt = "";
      img.loading = "lazy";
      btn.appendChild(img);
      btn.addEventListener("click", () => {
        stopSlideshowTimer();
        const dir = idx >= slideIdx ? 1 : -1;
        void renderSlide(idx, false, dir);
      });
      els.slideshowFilmstrip.appendChild(btn);
    });
  }

  function applySlideshowFilter(filterId) {
    activeFilterId = filterId || "all";
    if (activeFilterId === "all") {
      slideshowPhotos = allSlideshowPhotos.slice();
    } else {
      slideshowPhotos = allSlideshowPhotos.filter((p) => p.region === activeFilterId);
    }
    if (els.slideshowFilters) {
      els.slideshowFilters.querySelectorAll(".filter-pill").forEach((btn) => {
        const active = btn.dataset.filterId === activeFilterId;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-selected", String(active));
      });
    }
    renderFilmstrip();
    if (slideshowPhotos.length > 0) {
      void renderSlide(0, true, 1);
    }
  }

  function syncSlideshowUi() {
    if (!els.slideshowToggle) return;
    els.slideshowToggle.setAttribute("aria-pressed", String(slideshowPlaying));
    els.slideshowToggle.textContent = slideshowPlaying ? "Tạm dừng" : "Tự động";
    els.slideshowToggle.setAttribute(
      "aria-label",
      slideshowPlaying ? "Tạm dừng trình chiếu tự động" : "Tiếp tục trình chiếu tự động"
    );
  }

  function startSlideshowIfEligible() {
    stopSlideshowTimer();
    if (
      currentPage !== SLIDESHOW_PAGE ||
      !slideshowPlaying ||
      slideshowPhotos.length < 2 ||
      document.hidden ||
      (els.lightbox && !els.lightbox.hidden)
    ) {
      syncSlideshowUi();
      return;
    }
    syncSlideshowUi();
    preloadAdjacentSlides(slideIdx);
    slideshowTimer = window.setTimeout(() => {
      void renderSlide(slideIdx + 1, false, 1);
    }, 5200);
  }

  async function renderSlide(index, immediate = false, direction = 1) {
    if (!slideshowPhotos.length || !els.slideshowImgA || !els.slideshowImgB) return;
    const len = slideshowPhotos.length;
    slideIdx = ((index % len) + len) % len;
    const item = slideshowPhotos[slideIdx];
    const token = ++slideRenderToken;

    if (els.slideshowCounter) {
      els.slideshowCounter.textContent = `${slideIdx + 1} / ${len}`;
    }
    syncSlideshowUi();
    syncFilmstripActive();

    if (immediate || prefersReducedMotion()) {
      els.slideshowImgA.src = item.src;
      els.slideshowImgA.alt = item.alt || item.caption || "Khoảnh khắc Xuyên Việt 2026";
      els.slideshowImgA.setAttribute("aria-hidden", "false");
      els.slideshowImgA.className = "slideshow-layer is-visible";

      els.slideshowImgB.className = "slideshow-layer";
      els.slideshowImgB.setAttribute("aria-hidden", "true");

      activeSlideLayer = "a";
      updateSlideshowCaption(item.caption || "", true);
      preloadAdjacentSlides(slideIdx);
      startSlideshowIfEligible();
      return;
    }

    await preloadSlideImage(item.src);
    if (token !== slideRenderToken) return;

    const incoming = activeSlideLayer === "a" ? els.slideshowImgB : els.slideshowImgA;
    const outgoing = activeSlideLayer === "a" ? els.slideshowImgA : els.slideshowImgB;
    const dirClass = direction < 0 ? "dir-prev" : "dir-next";

    incoming.className = `slideshow-layer is-preparing ${dirClass}`;
    incoming.src = item.src;
    incoming.alt = item.alt || item.caption || "Khoảnh khắc Xuyên Việt 2026";
    incoming.setAttribute("aria-hidden", "false");

    if (typeof incoming.decode === "function") {
      try {
        await incoming.decode();
      } catch {
        // Không chặn luồng chuyển cảnh nếu trình duyệt bỏ qua decode
      }
    }
    if (token !== slideRenderToken) return;

    await waitNextFrames();
    if (token !== slideRenderToken) return;

    incoming.classList.remove("is-preparing", "dir-next", "dir-prev");
    incoming.classList.add("is-visible");

    outgoing.classList.remove("is-visible", "is-preparing", "dir-next", "dir-prev");
    outgoing.classList.add("is-leaving", dirClass);
    outgoing.setAttribute("aria-hidden", "true");

    activeSlideLayer = activeSlideLayer === "a" ? "b" : "a";
    updateSlideshowCaption(item.caption || "", false);
    preloadAdjacentSlides(slideIdx);
    startSlideshowIfEligible();
  }

  function showPage(targetPage) {
    const bounded = Math.min(TOTAL_PAGES, Math.max(1, targetPage));
    currentPage = bounded;
    toggleChapterDrawer(false);

    els.pages.forEach((section) => {
      const pageNum = Number(section.dataset.page);
      const active = pageNum === bounded;
      section.hidden = !active;
      section.classList.toggle("is-active", active);
    });

    els.dotButtons.forEach((btn) => {
      const pageNum = Number(btn.dataset.targetPage);
      const active = pageNum === bounded;
      btn.classList.toggle("is-active", active);
      if (active) {
        btn.setAttribute("aria-current", "step");
      } else {
        btn.removeAttribute("aria-current");
      }
    });

    if (els.pageCounter) {
      els.pageCounter.textContent = `${bounded} / ${TOTAL_PAGES}`;
    }
    if (els.prevBtn) {
      els.prevBtn.disabled = bounded <= 1;
    }
    if (els.nextBtn) {
      els.nextBtn.disabled = bounded >= TOTAL_PAGES;
    }

    syncChapterDrawerActive();
    startSlideshowIfEligible();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function updateAudioUi() {
    if (!els.audioToggle) return;
    if (!audioEnabled) {
      els.audioToggle.textContent = "♪ Im lặng";
      els.audioToggle.disabled = true;
      els.audioToggle.setAttribute("aria-pressed", "false");
      if (els.audioVolume) els.audioVolume.disabled = true;
      if (els.closingAudioBtn) els.closingAudioBtn.hidden = true;
      return;
    }

    els.audioToggle.disabled = false;
    if (els.audioVolume) els.audioVolume.disabled = false;
    els.audioToggle.textContent = audioPlaying ? "♪ Bật" : "♪ Tắt";
    els.audioToggle.setAttribute("aria-label", audioPlaying ? "Tạm dừng âm thanh" : "Phát âm thanh");
    els.audioToggle.setAttribute("aria-pressed", String(audioPlaying));
    if (els.closingAudioBtn) {
      els.closingAudioBtn.hidden = false;
      els.closingAudioBtn.textContent = audioPlaying ? "Tạm dừng âm nhạc" : "Phát âm nhạc";
    }
  }

  async function tryPlayAudio() {
    if (!audioEnabled || !els.bgMusic) return;
    try {
      await els.bgMusic.play();
      audioPlaying = true;
      updateAudioUi();
    } catch {
      audioPlaying = false;
      updateAudioUi();
      showToast("Chạm vào nút âm thanh để phát nhạc nền.");
    }
  }

  function toggleAudio() {
    if (!audioEnabled || !els.bgMusic) return;
    if (els.bgMusic.paused) {
      void tryPlayAudio();
    } else {
      els.bgMusic.pause();
      audioPlaying = false;
      updateAudioUi();
    }
  }

  let lightboxItems = [];
  let lightboxIndex = 0;

  function renderLightboxItem() {
    if (!els.lightboxImg) return;
    const item = lightboxItems[lightboxIndex];
    if (!item || !item.src) return;
    els.lightboxImg.src = item.src;
    const capText = item.caption || item.alt || "Khoảnh khắc Xuyên Việt 2026";
    els.lightboxImg.alt = capText;
    if (els.lightboxCaption) {
      els.lightboxCaption.textContent = item.caption || item.alt || "";
    }
    const multi = lightboxItems.length > 1;
    if (els.lightboxPrev) els.lightboxPrev.hidden = !multi;
    if (els.lightboxNext) els.lightboxNext.hidden = !multi;
    if (els.lightboxCounter) {
      els.lightboxCounter.hidden = !multi;
      els.lightboxCounter.textContent = multi ? `${lightboxIndex + 1} / ${lightboxItems.length}` : "";
    }
  }

  function stepLightbox(delta) {
    if (lightboxItems.length < 2) return;
    lightboxIndex = (lightboxIndex + delta + lightboxItems.length) % lightboxItems.length;
    renderLightboxItem();
  }

  function openLightbox(src, caption, items, startIndex) {
    if (!els.lightbox || !els.lightboxImg || !src) return;
    stopSlideshowTimer();
    if (Array.isArray(items) && items.length) {
      lightboxItems = items;
      lightboxIndex = Math.max(0, Math.min(Number(startIndex) || 0, items.length - 1));
    } else {
      lightboxItems = [{ src, caption }];
      lightboxIndex = 0;
    }
    renderLightboxItem();
    els.lightbox.hidden = false;
  }

  function closeLightbox() {
    if (!els.lightbox || !els.lightboxImg) return;
    els.lightbox.hidden = true;
    els.lightboxImg.src = "";
    lightboxItems = [];
    lightboxIndex = 0;
    startSlideshowIfEligible();
  }

  function createPolaroidCard(photo, idx, photosList) {
    const fig = document.createElement("figure");
    fig.className = "polaroid-card";
    fig.tabIndex = 0;

    const media = document.createElement("div");
    media.className = "polaroid-media";

    const indexBadge = document.createElement("span");
    indexBadge.className = "polaroid-index";
    indexBadge.textContent = String(idx + 1).padStart(2, "0");
    media.appendChild(indexBadge);

    const img = document.createElement("img");
    img.src = photo.src;
    img.alt = photo.alt || photo.caption || "Khoảnh khắc Xuyên Việt 2026";
    img.loading = "lazy";
    img.addEventListener("error", () => {
      fig.remove();
    });
    media.appendChild(img);
    fig.appendChild(media);

    if (photo.tag) {
      const tag = document.createElement("p");
      tag.className = "polaroid-tag";
      tag.textContent = photo.tag;
      fig.appendChild(tag);
    }

    if (photo.caption) {
      const cap = document.createElement("figcaption");
      cap.className = "polaroid-caption";
      cap.textContent = photo.caption;
      fig.appendChild(cap);
    }

    const triggerOpen = () => openLightbox(photo.src, photo.caption || photo.alt || "", photosList, idx);
    fig.addEventListener("click", triggerOpen);
    fig.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        triggerOpen();
      }
    });
    return fig;
  }

  function hydrateJourneyChapter(pageNum, chapterData) {
    if (!chapterData) return;
    const eyebrowEl = document.getElementById(`page${pageNum}-eyebrow`);
    const titleEl = document.getElementById(`page${pageNum}-title`);
    const routeEl = document.getElementById(`page${pageNum}-route`);
    const introEl = document.getElementById(`page${pageNum}-intro`);
    const noteEl = document.getElementById(`page${pageNum}-note`);
    const spotlightEl = document.getElementById(`page${pageNum}-spotlight`);
    const galleryEl = document.getElementById(`page${pageNum}-gallery`);

    if (eyebrowEl && chapterData.eyebrow) eyebrowEl.textContent = chapterData.eyebrow;
    if (titleEl && chapterData.title) titleEl.textContent = chapterData.title;
    if (routeEl) {
      routeEl.textContent = chapterData.routeMeta || "";
      routeEl.hidden = !chapterData.routeMeta;
    }
    if (introEl) introEl.textContent = chapterData.intro || "";
    if (noteEl) {
      noteEl.textContent = chapterData.storyNote || "";
      noteEl.hidden = !chapterData.storyNote;
    }

    if (spotlightEl) {
      spotlightEl.textContent = "";
      const spots = Array.isArray(chapterData.spotlightPhotos) ? chapterData.spotlightPhotos : [];
      spots.forEach((spot) => {
        if (!spot || !spot.src) return;
        const fig = document.createElement("figure");
        fig.className = "duo-card";
        fig.tabIndex = 0;

        const img = document.createElement("img");
        img.src = spot.src;
        img.alt = spot.alt || spot.caption || "";
        img.loading = "lazy";
        fig.appendChild(img);

        if (spot.caption) {
          const cap = document.createElement("figcaption");
          cap.className = "duo-caption";
          cap.textContent = spot.caption;
          fig.appendChild(cap);
        }

        const openFn = () => openLightbox(spot.src, spot.caption || spot.alt || "");
        fig.addEventListener("click", openFn);
        fig.addEventListener("keydown", (ev) => {
          if (ev.key === "Enter" || ev.key === " ") {
            ev.preventDefault();
            openFn();
          }
        });
        spotlightEl.appendChild(fig);
      });
    }

    if (galleryEl) {
      galleryEl.textContent = "";
      const photos = Array.isArray(chapterData.photos) ? chapterData.photos.filter((p) => p && p.src) : [];
      photos.forEach((photo, idx) => {
        galleryEl.appendChild(createPolaroidCard(photo, idx, photos));
      });
    }
  }

  function initBokehCanvas() {
    const canvas = els.bokehCanvas;
    if (!canvas || !canvas.getContext || prefersReducedMotion()) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let rafId = null;
    const motes = [];
    const burst = [];

    function resize() {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = width;
      canvas.height = height;
    }

    resize();
    window.addEventListener("resize", resize);

    for (let i = 0; i < 20; i += 1) {
      motes.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: 1.4 + Math.random() * 2.9,
        vx: (Math.random() - 0.5) * 0.2,
        vy: -0.14 - Math.random() * 0.22,
        alpha: 0.12 + Math.random() * 0.26,
        pine: i % 4 === 0,
      });
    }

    bokehBurstFn = () => {
      const cx = width * 0.5;
      const cy = height * 0.52;
      for (let i = 0; i < 24; i += 1) {
        const angle = (Math.PI * 2 * i) / 24 + Math.random() * 0.2;
        const speed = 0.8 + Math.random() * 2.1;
        burst.push({
          x: cx,
          y: cy,
          r: 2 + Math.random() * 2.6,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 0.35,
          life: 1.0,
          pine: i % 3 === 0,
        });
      }
    };

    function tick() {
      if (document.hidden) {
        rafId = null;
        return;
      }
      ctx.clearRect(0, 0, width, height);
      for (const m of motes) {
        m.x += m.vx;
        m.y += m.vy;
        if (m.y < -12) {
          m.y = height + 12;
          m.x = Math.random() * width;
        }
        if (m.x < -12) m.x = width + 12;
        if (m.x > width + 12) m.x = -12;

        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fillStyle = m.pine
          ? `rgba(69, 109, 85, ${m.alpha * 0.55})`
          : `rgba(182, 138, 72, ${m.alpha * 0.65})`;
        ctx.fill();
      }

      for (let i = burst.length - 1; i >= 0; i -= 1) {
        const b = burst[i];
        b.x += b.vx;
        b.y += b.vy;
        b.life -= 0.016;
        if (b.life <= 0) {
          burst.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fillStyle = b.pine
          ? `rgba(69, 109, 85, ${b.life * 0.65})`
          : `rgba(196, 148, 76, ${b.life * 0.72})`;
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(tick);
    }

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && rafId === null) {
        rafId = window.requestAnimationFrame(tick);
      }
    });

    rafId = window.requestAnimationFrame(tick);
  }

  function hydrateContent(data) {
    const meta = data.meta || {};
    const welcome = data.welcome || {};
    const audio = data.audio || {};
    const chapters = Array.isArray(data.chapters) ? data.chapters : [];
    const pages = data.pages || {};

    applyTheme(meta.style);
    const recipient = meta.recipientName || "Đại Gia Đình Thương Yêu";
    const occasion = meta.occasion || "Ký Ức Xuyên Việt 2026";
    document.title = `${occasion} — Gửi ${recipient}`;

    if (els.headerOccasion) els.headerOccasion.textContent = occasion;
    if (els.welcomeEyebrow && welcome.eyebrow) els.welcomeEyebrow.textContent = welcome.eyebrow;
    if (els.welcomeTitle) els.welcomeTitle.textContent = welcome.title || occasion;
    if (els.welcomeSubtitle && welcome.subtitle) els.welcomeSubtitle.textContent = welcome.subtitle;
    if (els.openBtn && welcome.buttonLabel) els.openBtn.textContent = welcome.buttonLabel;

    // Populate Quick-Jump 10-Chapter Drawer
    if (els.chapterList) {
      els.chapterList.textContent = "";
      chapters.forEach((ch) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "chapter-item-btn";
        btn.dataset.targetPage = String(ch.page);

        const code = document.createElement("span");
        code.className = "chapter-item-code";
        code.textContent = ch.code || String(ch.page);
        btn.appendChild(code);

        const textWrap = document.createElement("span");
        textWrap.className = "chapter-item-text";

        const t = document.createElement("span");
        t.className = "chapter-item-title";
        t.textContent = ch.shortTitle || `Trang ${ch.page}`;
        textWrap.appendChild(t);

        if (ch.subtitle) {
          const s = document.createElement("span");
          s.className = "chapter-item-sub";
          s.textContent = ch.subtitle;
          textWrap.appendChild(s);
        }

        btn.appendChild(textWrap);
        btn.addEventListener("click", () => {
          showPage(Number(ch.page));
        });
        els.chapterList.appendChild(btn);
      });
      syncChapterDrawerActive();
    }

    // Audio setup
    if (audio.enabled && typeof audio.src === "string" && audio.src.trim()) {
      audioEnabled = true;
      els.bgMusic.src = audio.src.trim();
      const vol = typeof audio.defaultVolume === "number"
        ? Math.min(0.4, Math.max(0.25, audio.defaultVolume))
        : 0.32;
      els.bgMusic.volume = vol;
      if (els.audioVolume) els.audioVolume.value = String(Math.round(vol * 100));
      if (els.welcomeHint && audio.title) {
        els.welcomeHint.textContent = `Nhạc nền: ${audio.title}`;
      }
    } else {
      audioEnabled = false;
      if (els.welcomeHint) {
        els.welcomeHint.textContent = "Phiên bản lưu niệm tinh gọn (chế độ không âm thanh).";
      }
    }
    updateAudioUi();

    // TRANG 01 — CHÂN DUNG ĐẠI GIA ĐÌNH & BẢN ĐỒ CUNG ĐƯỜNG CHỮ S
    const p1 = pages.page1 || {};
    const p1Name = document.getElementById("page1-name");
    const p1Headline = document.getElementById("page1-headline");
    const p1Message = document.getElementById("page1-message");
    const p1Badge = document.getElementById("page1-badge");
    const p1Img = document.getElementById("page1-portrait");
    const p1Mono = document.getElementById("page1-monogram");
    const p1Stats = document.getElementById("page1-stats");
    const p1Stops = document.getElementById("page1-route-stops");

    if (p1Name) p1Name.textContent = recipient;
    if (p1Headline) p1Headline.textContent = p1.headline || occasion;
    if (p1Message) p1Message.textContent = p1.openingMessage || "";
    if (p1Badge) {
      if (meta.anniversaryDate) {
        p1Badge.textContent = meta.anniversaryDate;
        p1Badge.hidden = false;
      } else {
        p1Badge.hidden = true;
      }
    }

    if (els.welcomeCameo && p1.portraitSrc) {
      els.welcomeCameo.src = p1.portraitSrc;
      els.welcomeCameo.alt = p1.portraitAlt || `Hình ảnh ${recipient}`;
    }

    if (p1Img && p1Mono) {
      const showFallback = () => {
        p1Img.hidden = true;
        p1Mono.textContent = getMonogram(recipient);
        p1Mono.hidden = false;
      };
      if (p1.portraitSrc) {
        p1Img.src = p1.portraitSrc;
        p1Img.alt = p1.portraitAlt || `Hình ảnh ${recipient}`;
        p1Img.hidden = false;
        p1Mono.hidden = true;
        p1Img.addEventListener("error", showFallback, { once: true });
      } else {
        showFallback();
      }
    }

    if (p1Stats) {
      p1Stats.textContent = "";
      const stats = Array.isArray(p1.stats) ? p1.stats : [];
      stats.forEach((st) => {
        const chip = document.createElement("div");
        chip.className = "stat-chip";
        const val = document.createElement("span");
        val.className = "stat-value";
        val.textContent = st.value || "";
        const lbl = document.createElement("span");
        lbl.className = "stat-label";
        lbl.textContent = st.label || "";
        chip.appendChild(val);
        chip.appendChild(lbl);
        p1Stats.appendChild(chip);
      });
    }

    if (p1Stops) {
      p1Stops.textContent = "";
      const stops = Array.isArray(p1.routeStops) ? p1.routeStops : [];
      stops.forEach((st) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "atlas-stop-btn";

        const top = document.createElement("div");
        top.className = "atlas-stop-top";
        const badge = document.createElement("span");
        badge.className = "atlas-stop-badge";
        badge.textContent = st.badge || "";
        const cta = document.createElement("span");
        cta.className = "atlas-stop-cta";
        cta.textContent = `Mở Trang ${st.targetPage} →`;
        top.appendChild(badge);
        top.appendChild(cta);
        btn.appendChild(top);

        const name = document.createElement("span");
        name.className = "atlas-stop-name";
        name.textContent = st.name || "";
        btn.appendChild(name);

        if (st.detail) {
          const detail = document.createElement("span");
          detail.className = "atlas-stop-detail";
          detail.textContent = st.detail;
          btn.appendChild(detail);
        }

        btn.addEventListener("click", () => {
          showPage(Number(st.targetPage) || 2);
        });
        p1Stops.appendChild(btn);
      });
    }

    // TRANG 02 -> TRANG 06 — 5 CHẶNG ĐƯỜNG XUYÊN VIỆT
    const jc = pages.journeyChapters || {};
    hydrateJourneyChapter(2, pages.page2 || jc.page2);
    hydrateJourneyChapter(3, pages.page3 || jc.page3);
    hydrateJourneyChapter(4, pages.page4 || jc.page4);
    hydrateJourneyChapter(5, pages.page5 || jc.page5);
    hydrateJourneyChapter(6, pages.page6 || jc.page6);

    // TRANG 07 — NHỮNG MÁI ẤM & THẾ HỆ TRONG ĐẠI GIA ĐÌNH
    const p7 = pages.page7 || {};
    const p7Eyebrow = document.getElementById("page7-eyebrow");
    const p7Title = document.getElementById("page7-title");
    const p7Intro = document.getElementById("page7-intro");
    const p7Grid = document.getElementById("page7-households");
    const p7Note = document.getElementById("page7-expansion-note");

    if (p7Eyebrow && p7.eyebrow) p7Eyebrow.textContent = p7.eyebrow;
    if (p7Title && p7.title) p7Title.textContent = p7.title;
    if (p7Intro) p7Intro.textContent = p7.intro || "";
    if (p7Note) {
      p7Note.textContent = p7.expansionNote || "";
      p7Note.hidden = !p7.expansionNote;
    }

    if (p7Grid) {
      p7Grid.textContent = "";
      const list = Array.isArray(p7.households) ? p7.households : [];
      list.forEach((h) => {
        const card = document.createElement("article");
        card.className = "household-card";

        const photoRow = document.createElement("div");
        photoRow.className = "household-photos";

        [
          { src: h.mainSrc, alt: h.mainAlt || h.title },
          { src: h.subSrc, alt: h.subAlt || h.title },
        ].forEach((ph) => {
          if (!ph.src) return;
          const pBtn = document.createElement("button");
          pBtn.type = "button";
          pBtn.className = "household-photo-btn";
          pBtn.setAttribute("aria-label", `Phóng lớn ảnh: ${ph.alt}`);
          const img = document.createElement("img");
          img.src = ph.src;
          img.alt = ph.alt || "";
          img.loading = "lazy";
          pBtn.appendChild(img);
          pBtn.addEventListener("click", () => openLightbox(ph.src, ph.alt || h.title || ""));
          photoRow.appendChild(pBtn);
        });
        card.appendChild(photoRow);

        if (h.badge) {
          const b = document.createElement("span");
          b.className = "household-badge";
          b.textContent = h.badge;
          card.appendChild(b);
        }

        const t = document.createElement("h3");
        t.className = "household-title";
        t.textContent = h.title || "";
        card.appendChild(t);

        const d = document.createElement("p");
        d.className = "household-desc";
        d.textContent = h.description || "";
        card.appendChild(d);

        p7Grid.appendChild(card);
      });
    }

    // TRANG 08 — RẠP CHIẾU PHIM TỔNG HỢP 31 KHOẢNH KHẮC
    const p8 = pages.page8 || {};
    const p8Eyebrow = document.getElementById("page8-eyebrow");
    const p8Title = document.getElementById("page8-title");
    const p8Intro = document.getElementById("page8-intro");
    if (p8Eyebrow && p8.eyebrow) p8Eyebrow.textContent = p8.eyebrow;
    if (p8Title && p8.title) p8Title.textContent = p8.title;
    if (p8Intro) p8Intro.textContent = p8.intro || "";

    allSlideshowPhotos = Array.isArray(p8.slideshowPhotos)
      ? p8.slideshowPhotos.filter((p) => p && p.src)
      : [];

    if (els.slideshowFilters) {
      els.slideshowFilters.textContent = "";
      const filters = Array.isArray(p8.filters) ? p8.filters : [];
      filters.forEach((f) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.role = "tab";
        btn.className = "filter-pill";
        btn.dataset.filterId = f.id;
        btn.textContent = f.label;
        btn.addEventListener("click", () => applySlideshowFilter(f.id));
        els.slideshowFilters.appendChild(btn);
      });
    }
    applySlideshowFilter("all");

    // TRANG 09 — LỜI TỪ TRÁI TIM & 3 PHONG ẤN SÁP TRI ÂN
    const p9 = pages.page9 || {};
    const p9Eyebrow = document.getElementById("page9-eyebrow");
    const p9Title = document.getElementById("page9-title");
    const p9KeepsakeWrap = document.getElementById("page9-keepsake-wrap");
    const p9Keepsake = document.getElementById("page9-keepsake");
    const p9KeepsakeCap = document.getElementById("page9-keepsake-caption");
    const p9Salutation = document.getElementById("page9-salutation");
    const p9Body = document.getElementById("page9-paragraphs");
    const p9Sig = document.getElementById("page9-signature");
    const p9TributeIntro = document.getElementById("page9-tribute-intro");
    const sealsRow = document.getElementById("tribute-seals-buttons");
    const sealCard = document.getElementById("tribute-seal-card");
    const sealHeading = document.getElementById("tribute-seal-heading");
    const sealMessage = document.getElementById("tribute-seal-message");

    if (p9Eyebrow && p9.eyebrow) p9Eyebrow.textContent = p9.eyebrow;
    if (p9Title && p9.title) p9Title.textContent = p9.title;
    if (p9KeepsakeWrap && p9Keepsake && p9.keepsakeSrc) {
      p9Keepsake.src = p9.keepsakeSrc;
      p9Keepsake.alt = p9.keepsakeAlt || "Khoảnh khắc gia đình tại Đà Lạt";
      if (p9KeepsakeCap) {
        p9KeepsakeCap.textContent = p9.keepsakeCaption || "";
        p9KeepsakeCap.hidden = !p9.keepsakeCaption;
      }
      p9KeepsakeWrap.hidden = false;
    }
    if (p9Salutation) p9Salutation.textContent = p9.salutation || "";
    if (p9Body) {
      p9Body.textContent = "";
      const paras = Array.isArray(p9.paragraphs) ? p9.paragraphs : [];
      paras.forEach((line) => {
        const p = document.createElement("p");
        p.textContent = line;
        p9Body.appendChild(p);
      });
    }
    if (p9Sig) {
      const sender = (meta.senderName || "").trim();
      p9Sig.textContent = p9.signature || (sender ? `Thương kính,\n${sender}` : "");
      p9Sig.hidden = !p9Sig.textContent;
    }
    if (p9TributeIntro) p9TributeIntro.textContent = p9.tributeIntro || "";

    if (sealsRow && sealCard && sealHeading && sealMessage) {
      sealsRow.textContent = "";
      let activeSealId = "";
      const seals = Array.isArray(p9.tributeSeals) ? p9.tributeSeals : [];
      seals.forEach((seal) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn-wax-secret";
        btn.dataset.sealId = seal.id;
        btn.setAttribute("aria-expanded", "false");
        btn.textContent = seal.buttonLabel || "✦ Mở phong ấn";

        btn.addEventListener("click", () => {
          if (activeSealId === seal.id && !sealCard.hidden) {
            sealCard.hidden = true;
            activeSealId = "";
            btn.classList.remove("is-selected");
            btn.setAttribute("aria-expanded", "false");
            return;
          }
          activeSealId = seal.id;
          sealsRow.querySelectorAll(".btn-wax-secret").forEach((b) => {
            const match = b.dataset.sealId === seal.id;
            b.classList.toggle("is-selected", match);
            b.setAttribute("aria-expanded", String(match));
          });
          sealHeading.textContent = seal.recipient || "";
          sealMessage.textContent = seal.message || "";
          sealCard.hidden = false;
          if (bokehBurstFn) bokehBurstFn();
        });
        sealsRow.appendChild(btn);
      });
    }

    // TRANG 10 — LỜI HẸN TƯƠNG LAI & LA BÀN HẸN ƯỚC CUNG ĐƯỜNG TIẾP THEO
    const p10 = pages.page10 || {};
    const p10Eyebrow = document.getElementById("page10-eyebrow");
    const p10Title = document.getElementById("page10-title");
    const p10VisualWrap = document.getElementById("page10-visual-wrap");
    const p10Visual = document.getElementById("page10-visual");
    const p10Wish = document.getElementById("page10-wish");
    const p10Note = document.getElementById("page10-note");
    const plannerHeading = document.getElementById("planner-heading");
    const plannerSub = document.getElementById("planner-subheading");
    const tripsGrid = document.getElementById("next-trips-grid");
    const pledgeCard = document.getElementById("next-trip-pledge");
    const pledgeTitle = document.getElementById("pledge-title");
    const pledgeRoute = document.getElementById("pledge-route");
    const pledgeVision = document.getElementById("pledge-vision");
    const copyPledgeBtn = document.getElementById("copy-pledge-btn");

    if (p10Eyebrow && p10.eyebrow) p10Eyebrow.textContent = p10.eyebrow;
    if (p10Title && p10.title) p10Title.textContent = p10.title;
    if (p10Wish) p10Wish.textContent = p10.futureWish || "";
    if (p10Note) p10Note.textContent = p10.closingNote || "";
    if (plannerHeading && p10.plannerHeading) plannerHeading.textContent = p10.plannerHeading;
    if (plannerSub) plannerSub.textContent = p10.plannerSubheading || "";

    if (p10VisualWrap && p10Visual && p10.closingImageSrc) {
      p10Visual.src = p10.closingImageSrc;
      p10Visual.alt = p10.closingImageAlt || `Hình ảnh kết thúc dành cho ${recipient}`;
      p10VisualWrap.hidden = false;
    }

    if (tripsGrid && pledgeCard && pledgeTitle && pledgeRoute && pledgeVision) {
      tripsGrid.textContent = "";
      const trips = Array.isArray(p10.nextTrips) ? p10.nextTrips : [];

      const selectTrip = (trip, triggerCelebration) => {
        tripsGrid.querySelectorAll(".next-trip-btn").forEach((b) => {
          const selected = b.dataset.tripId === trip.id;
          b.classList.toggle("is-selected", selected);
          b.setAttribute("aria-pressed", String(selected));
        });
        pledgeTitle.textContent = trip.title || "";
        pledgeRoute.textContent = trip.route || "";
        pledgeVision.textContent = trip.vision || "";
        pledgeCard.hidden = false;
        currentPledgeCopyText =
          `✦ LỜI HẸN ĐẠI GIA ĐÌNH SAU CHUYẾN XUYÊN VIỆT 2026 (3.642 KM) ✦\n` +
          `Cung đường tiếp theo: ${trip.title}\n` +
          `Lộ trình dự kiến: ${trip.route}\n` +
          `“Còn sức khỏe của Bố Mẹ, còn sự đồng lòng của ba anh em — đại gia đình mình lại cùng nhau lên đường!”`;
        try {
          window.localStorage.setItem(PLEDGE_STORAGE_KEY, trip.id);
        } catch {
          // Bỏ qua nếu chế độ riêng tư chặn localStorage
        }
        if (triggerCelebration && bokehBurstFn) bokehBurstFn();
      };

      trips.forEach((trip) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "next-trip-btn";
        btn.dataset.tripId = trip.id;
        btn.setAttribute("aria-pressed", "false");

        const s = document.createElement("span");
        s.className = "next-trip-season";
        s.textContent = trip.season || "";
        btn.appendChild(s);

        const t = document.createElement("span");
        t.className = "next-trip-title";
        t.textContent = trip.title || "";
        btn.appendChild(t);

        const r = document.createElement("span");
        r.className = "next-trip-route";
        r.textContent = trip.route || "";
        btn.appendChild(r);

        btn.addEventListener("click", () => selectTrip(trip, true));
        tripsGrid.appendChild(btn);
      });

      try {
        const savedId = window.localStorage.getItem(PLEDGE_STORAGE_KEY);
        const matched = trips.find((t) => t.id === savedId);
        if (matched) selectTrip(matched, false);
      } catch {
        // Không cần khôi phục nếu trình duyệt chặn localStorage
      }
    }

    if (copyPledgeBtn) {
      copyPledgeBtn.addEventListener("click", async () => {
        if (!currentPledgeCopyText) return;
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(currentPledgeCopyText);
            showToast("Đã sao chép lời hẹn! Anh chị có thể dán ngay vào nhóm Zalo đại gia đình.");
            return;
          }
        } catch {
          // Fallback bên dưới
        }
        showToast("Đã ghi nhận dấu ấn hẹn ước cung đường mới của đại gia đình!");
      });
    }

    if (els.fbBtn) {
      const safeFb = validateFacebookUrl(meta.facebookUrl);
      if (safeFb) {
        els.fbBtn.href = safeFb;
        els.fbBtn.textContent = meta.facebookVerified
          ? "Kết nối Facebook chính chủ"
          : "Kết nối Facebook";
        els.fbBtn.hidden = false;
      } else {
        els.fbBtn.hidden = true;
      }
    }
  }

  function bindEvents() {
    if (els.openBtn && els.overlay) {
      els.openBtn.addEventListener("click", () => {
        if (audioEnabled) {
          void tryPlayAudio();
        }
        if (bokehBurstFn) bokehBurstFn();
        showPage(1);

        if (prefersReducedMotion()) {
          els.overlay.classList.add("is-dismissed");
          if (els.stage) els.stage.focus({ preventScroll: true });
          return;
        }

        els.overlay.classList.add("is-opening");
        window.setTimeout(() => {
          els.overlay.classList.add("is-dismissed");
          if (els.stage) els.stage.focus({ preventScroll: true });
        }, 720);
      });
    }

    if (els.chapterMenuBtn) {
      els.chapterMenuBtn.addEventListener("click", () => toggleChapterDrawer());
    }
    if (els.chapterDrawerClose) {
      els.chapterDrawerClose.addEventListener("click", () => toggleChapterDrawer(false));
    }

    // Interactive SVG Vietnam Map Pins
    document.querySelectorAll(".map-pin[data-jump-page]").forEach((pin) => {
      const jump = () => {
        const target = Number(pin.getAttribute("data-jump-page")) || 1;
        if (target === 1) {
          showToast("Hà Nội — Điểm xuất phát (05:43 30/05) và về đích bình an (14/06 · 3.642 km).");
        } else {
          showPage(target);
        }
      };
      pin.addEventListener("click", jump);
      pin.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          jump();
        }
      });
    });

    if (els.prevBtn) {
      els.prevBtn.addEventListener("click", () => showPage(currentPage - 1));
    }
    if (els.nextBtn) {
      els.nextBtn.addEventListener("click", () => showPage(currentPage + 1));
    }

    els.dotButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        showPage(Number(btn.dataset.targetPage));
      });
    });

    if (els.fontDec) {
      els.fontDec.addEventListener("click", () => setFontScale(fontScale - 0.08));
    }
    if (els.fontInc) {
      els.fontInc.addEventListener("click", () => setFontScale(fontScale + 0.08));
    }

    if (els.audioToggle) {
      els.audioToggle.addEventListener("click", toggleAudio);
    }
    if (els.closingAudioBtn) {
      els.closingAudioBtn.addEventListener("click", toggleAudio);
    }
    if (els.audioVolume && els.bgMusic) {
      els.audioVolume.addEventListener("input", () => {
        const val = Number(els.audioVolume.value) / 100;
        els.bgMusic.volume = Math.min(1, Math.max(0, val));
      });
    }

    if (els.slideshowPrev) {
      els.slideshowPrev.addEventListener("click", () => {
        stopSlideshowTimer();
        void renderSlide(slideIdx - 1, false, -1);
      });
    }
    if (els.slideshowNext) {
      els.slideshowNext.addEventListener("click", () => {
        stopSlideshowTimer();
        void renderSlide(slideIdx + 1, false, 1);
      });
    }
    if (els.slideshowToggle) {
      els.slideshowToggle.addEventListener("click", () => {
        slideshowPlaying = !slideshowPlaying;
        startSlideshowIfEligible();
      });
    }

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        stopSlideshowTimer();
      } else {
        startSlideshowIfEligible();
      }
    });

    if (els.replayBtn) {
      els.replayBtn.addEventListener("click", () => {
        showPage(1);
      });
    }

    if (els.lightboxClose) {
      els.lightboxClose.addEventListener("click", closeLightbox);
    }
    if (els.lightboxPrev) {
      els.lightboxPrev.addEventListener("click", (ev) => {
        ev.stopPropagation();
        stepLightbox(-1);
      });
    }
    if (els.lightboxNext) {
      els.lightboxNext.addEventListener("click", (ev) => {
        ev.stopPropagation();
        stepLightbox(1);
      });
    }
    if (els.lightbox) {
      els.lightbox.addEventListener("click", (ev) => {
        if (ev.target === els.lightbox) closeLightbox();
      });
      let lbTouchX = 0;
      let lbTouchY = 0;
      els.lightbox.addEventListener("touchstart", (ev) => {
        if (!ev.touches || !ev.touches.length) return;
        lbTouchX = ev.touches[0].clientX;
        lbTouchY = ev.touches[0].clientY;
      }, { passive: true });
      els.lightbox.addEventListener("touchend", (ev) => {
        if (!ev.changedTouches || !ev.changedTouches.length) return;
        const dx = ev.changedTouches[0].clientX - lbTouchX;
        const dy = ev.changedTouches[0].clientY - lbTouchY;
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          stepLightbox(dx < 0 ? 1 : -1);
        }
      }, { passive: true });
    }

    document.addEventListener("keydown", (ev) => {
      if (els.lightbox && !els.lightbox.hidden) {
        if (ev.key === "Escape") closeLightbox();
        if (ev.key === "ArrowRight") stepLightbox(1);
        if (ev.key === "ArrowLeft") stepLightbox(-1);
        return;
      }
      if (els.chapterDrawer && !els.chapterDrawer.hidden && ev.key === "Escape") {
        toggleChapterDrawer(false);
        return;
      }
      if (els.overlay && !els.overlay.classList.contains("is-dismissed")) return;
      if (ev.key === "ArrowRight") showPage(currentPage + 1);
      if (ev.key === "ArrowLeft") showPage(currentPage - 1);
      if (ev.key === "Home") showPage(1);
      if (ev.key === "End") showPage(TOTAL_PAGES);
    });

    const slideMatte = els.slideshowWrap
      ? els.slideshowWrap.querySelector(".slideshow-matte")
      : null;
    if (slideMatte) {
      let slideTouchX = 0;
      let slideTouchY = 0;
      slideMatte.addEventListener("touchstart", (ev) => {
        if (ev.changedTouches.length !== 1) return;
        slideTouchX = ev.changedTouches[0].clientX;
        slideTouchY = ev.changedTouches[0].clientY;
      }, { passive: true });

      slideMatte.addEventListener("touchend", (ev) => {
        if (ev.changedTouches.length !== 1) return;
        const dx = ev.changedTouches[0].clientX - slideTouchX;
        const dy = ev.changedTouches[0].clientY - slideTouchY;
        if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.3) {
          stopSlideshowTimer();
          if (dx < 0) void renderSlide(slideIdx + 1, false, 1);
          if (dx > 0) void renderSlide(slideIdx - 1, false, -1);
        }
      }, { passive: true });
    }

    let touchStartX = 0;
    let touchStartY = 0;
    if (els.stage) {
      els.stage.addEventListener("touchstart", (ev) => {
        if (ev.target && ev.target.closest && ev.target.closest("#memory-slideshow")) return;
        if (ev.changedTouches.length !== 1) return;
        touchStartX = ev.changedTouches[0].clientX;
        touchStartY = ev.changedTouches[0].clientY;
      }, { passive: true });

      els.stage.addEventListener("touchend", (ev) => {
        if (ev.target && ev.target.closest && ev.target.closest("#memory-slideshow")) return;
        if (ev.changedTouches.length !== 1) return;
        const dx = ev.changedTouches[0].clientX - touchStartX;
        const dy = ev.changedTouches[0].clientY - touchStartY;
        if (Math.abs(dx) > 54 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          if (dx < 0) showPage(currentPage + 1);
          if (dx > 0) showPage(currentPage - 1);
        }
      }, { passive: true });
    }
  }

  async function init() {
    initBokehCanvas();
    bindEvents();
    showPage(1);
    try {
      if (window.__GIFT_CONTENT__) {
        hydrateContent(window.__GIFT_CONTENT__);
        return;
      }
      const res = await fetch("./data/content.json", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      hydrateContent(data);
    } catch {
      showToast("Hãy mở website qua HTTP server cục bộ để tải đầy đủ dữ liệu quà tặng.");
    }
  }

  init();
})();
