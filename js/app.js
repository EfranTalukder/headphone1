(() => {
  "use strict";

  const FRAME_COUNT = 192;
  const FRAME_PATH = "frames/frame_";
  const FRAME_EXT = ".webp";

  // ── DOM refs ──
  const loader = document.getElementById("loader");
  const loaderBar = document.getElementById("loader-bar");
  const loaderPercent = document.getElementById("loader-percent");
  const canvasContainer = document.getElementById("canvas-container");
  const hero = document.getElementById("hero");
  const heroLabel = document.querySelector(".hero-label");
  const heroHeading = document.querySelector(".hero-heading");
  const heroTagline = document.querySelector(".hero-tagline");
  const heroActions = document.querySelector(".hero-actions");
  const scrollIndicator = document.querySelector(".scroll-indicator");
  const scrollSpacer = document.getElementById("scroll-spacer");
  const siteHeader = document.getElementById("site-header");
  const canvasVignette = document.getElementById("canvas-vignette");

  // ── Three.js setup ──
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(0x050510, 1);
  canvasContainer.appendChild(renderer.domElement);

  const geometry = new THREE.PlaneGeometry(2, 2);
  const material = new THREE.MeshBasicMaterial({ map: null, transparent: false });
  const mesh = new THREE.Mesh(geometry, material);
  scene.add(mesh);

  // ── Frame loading ──
  const textures = new Array(FRAME_COUNT);
  let loadedCount = 0;
  let currentFrame = -1;

  function framePath(index) {
    const num = String(index + 1).padStart(4, "0");
    return `${FRAME_PATH}${num}${FRAME_EXT}`;
  }

  const textureLoader = new THREE.TextureLoader();

  function loadFrame(index) {
    return new Promise((resolve) => {
      textureLoader.load(
        framePath(index),
        (tex) => {
          tex.minFilter = THREE.LinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.encoding = THREE.sRGBEncoding;
          textures[index] = tex;
          loadedCount++;
          const pct = Math.round((loadedCount / FRAME_COUNT) * 100);
          loaderBar.style.width = pct + "%";
          loaderPercent.textContent = pct + "%";
          resolve();
        },
        undefined,
        () => { loadedCount++; resolve(); }
      );
    });
  }

  async function loadAllFrames() {
    const first = [];
    for (let i = 0; i < Math.min(10, FRAME_COUNT); i++) first.push(loadFrame(i));
    await Promise.all(first);
    showFrame(0);

    const batchSize = 20;
    for (let start = 10; start < FRAME_COUNT; start += batchSize) {
      const batch = [];
      for (let i = start; i < Math.min(start + batchSize, FRAME_COUNT); i++) {
        batch.push(loadFrame(i));
      }
      await Promise.all(batch);
    }

    loader.classList.add("hidden");
    canvasContainer.classList.add("visible");
    initScrollSections();
    initReviews();
    initSpecRows();
    initCounters();
  }

  // ── Rendering ──
  function showFrame(index) {
    if (index === currentFrame || !textures[index]) return;
    currentFrame = index;
    material.map = textures[index];
    material.needsUpdate = true;
    updateUVs(textures[index]);
    renderer.render(scene, camera);
  }

  function updateUVs(tex) {
    if (!tex || !tex.image) return;
    const imgAspect = tex.image.width / tex.image.height;
    const vpAspect = window.innerWidth / window.innerHeight;
    let scaleX = 1, scaleY = 1;
    if (vpAspect > imgAspect) {
      scaleY = imgAspect / vpAspect;
    } else {
      scaleX = vpAspect / imgAspect;
    }
    tex.offset.set((1 - scaleX) / 2, (1 - scaleY) / 2);
    tex.repeat.set(scaleX, scaleY);
  }

  // ── Scroll progress ──
  function getScrollProgress() {
    const spacerTop = scrollSpacer.offsetTop;
    const spacerHeight = scrollSpacer.offsetHeight;
    const progress = (window.scrollY - spacerTop) / spacerHeight;
    return Math.max(0, Math.min(1, progress));
  }

  // ── PINNED CARD SYSTEM ──
  // Each card is fixed on screen. It fades in, stays pinned while you scroll,
  // then fades out as the next card fades in.

  const sectionConfigs = [];

  function initScrollSections() {
    const sections = scrollSpacer.querySelectorAll(".scroll-section");
    const count = sections.length;

    // Each section gets an equal chunk of scroll progress
    // With 6 sections over 0-100%, each gets ~15% with transition overlap
    const sectionSize = 0.90 / count; // 90% of scroll used, 5% margin each end
    const fadeTime = 0.025; // 2.5% scroll for fade in/out

    sections.forEach((section, i) => {
      const enter = 0.04 + i * sectionSize;
      const leave = enter + sectionSize;

      // Card layout:
      // [enter] -> [enter + fadeTime] = fade in
      // [enter + fadeTime] -> [leave - fadeTime] = FULLY VISIBLE (pinned)
      // [leave - fadeTime] -> [leave] = fade out

      sectionConfigs.push({
        el: section,
        enter: enter,
        holdStart: enter + fadeTime,
        holdEnd: leave - fadeTime,
        leave: leave,
        animation: section.dataset.animation || "fade-up",
        hasAnimated: false
      });

      // Set initial state
      section.style.opacity = "0";
      section.style.pointerEvents = "none";
      resetChildren(section, section.dataset.animation || "fade-up");
    });
  }

  function updateSections(progress) {
    sectionConfigs.forEach((cfg) => {
      let opacity = 0;

      if (progress >= cfg.enter && progress <= cfg.leave) {
        if (progress < cfg.holdStart) {
          // Fading in
          opacity = (progress - cfg.enter) / (cfg.holdStart - cfg.enter);
        } else if (progress > cfg.holdEnd) {
          // Fading out
          opacity = (cfg.leave - progress) / (cfg.leave - cfg.holdEnd);
        } else {
          // Fully visible — pinned
          opacity = 1;
        }
      }

      opacity = Math.max(0, Math.min(1, opacity));
      cfg.el.style.opacity = opacity;
      cfg.el.style.pointerEvents = opacity > 0.5 ? "auto" : "none";

      // Animate children in once
      if (opacity > 0.3 && !cfg.hasAnimated) {
        cfg.hasAnimated = true;
        animateChildren(cfg.el, cfg.animation);
      }

      // Reset when fully gone so it re-animates if user scrolls back
      if (opacity === 0 && cfg.hasAnimated) {
        cfg.hasAnimated = false;
        resetChildren(cfg.el, cfg.animation);
      }
    });
  }

  // ── Child element animations (staggered entrance) ──
  function getChildren(section) {
    return section.querySelectorAll(
      ".section-label, .section-heading, .section-body, .stat, .stats-content .section-heading, .stats-content .section-label"
    );
  }

  function animateChildren(section, type) {
    const children = getChildren(section);
    children.forEach((child, i) => {
      const delay = i * 0.1;
      child.style.transition = [
        `opacity 0.6s cubic-bezier(0.16, 1, 0.3, 1) ${delay}s`,
        `transform 0.6s cubic-bezier(0.16, 1, 0.3, 1) ${delay}s`,
        `clip-path 0.8s cubic-bezier(0.16, 1, 0.3, 1) ${delay}s`
      ].join(", ");
      child.style.opacity = "1";
      child.style.transform = "translate(0, 0)";
      if (type === "clip-reveal") child.style.clipPath = "inset(0% 0 0 0)";
    });
  }

  function resetChildren(section, type) {
    const children = getChildren(section);
    children.forEach((child) => {
      child.style.transition = "none";
      child.style.opacity = "0";
      switch (type) {
        case "slide-left":
          child.style.transform = "translateX(-40px)";
          break;
        case "slide-right":
          child.style.transform = "translateX(40px)";
          break;
        case "clip-reveal":
          child.style.clipPath = "inset(100% 0 0 0)";
          child.style.transform = "translateY(15px)";
          break;
        case "stagger-up":
          child.style.transform = "translateY(40px)";
          break;
        case "fade-up":
        default:
          child.style.transform = "translateY(30px)";
          break;
      }
    });
  }

  // ── Counter animations ──
  function initCounters() {
    const counters = document.querySelectorAll(".stat-number");
    const observed = new Set();

    // Use scroll-based trigger since stats are fixed position
    function checkCounters(progress) {
      const statsCfg = sectionConfigs.find(c => c.el.classList.contains("section-stats"));
      if (!statsCfg) return;
      if (progress >= statsCfg.holdStart && !observed.has("done")) {
        observed.add("done");
        counters.forEach(el => {
          const target = parseFloat(el.dataset.value);
          animateCounter(el, 0, target, 1800);
        });
      }
    }

    // Attach to scroll
    window._checkCounters = checkCounters;
  }

  function animateCounter(el, start, end, duration) {
    const startTime = performance.now();
    function tick(now) {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      el.textContent = Math.round(start + (end - start) * eased);
      if (progress < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  // ── Reviews intersection observer ──
  function initReviews() {
    const reviews = document.querySelectorAll(".review");
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) entry.target.classList.add("visible");
      });
    }, { threshold: 0.15 });
    reviews.forEach(r => observer.observe(r));
  }

  // ── Spec rows intersection observer ──
  function initSpecRows() {
    const rows = document.querySelectorAll(".spec-row");
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) entry.target.classList.add("visible");
      });
    }, { threshold: 0.1 });
    rows.forEach((row, i) => {
      row.style.transitionDelay = (i * 0.05) + "s";
      observer.observe(row);
    });
  }

  // ── Main scroll handler ──
  function onScroll() {
    const scrollTop = window.scrollY;
    const heroHeight = hero.offsetHeight;

    // Nav background
    siteHeader.classList.toggle("scrolled", scrollTop > 50);

    // Hero parallax
    const heroProgress = Math.min(1, scrollTop / (heroHeight * 0.6));
    hero.style.opacity = 1 - heroProgress;
    if (heroLabel) heroLabel.style.transform = `translateY(${-scrollTop * 0.15}px)`;
    if (heroHeading) heroHeading.style.transform = `translateY(${-scrollTop * 0.35}px)`;
    if (heroTagline) heroTagline.style.transform = `translateY(${-scrollTop * 0.5}px)`;
    if (heroActions) heroActions.style.transform = `translateY(${-scrollTop * 0.45}px)`;
    if (scrollIndicator) scrollIndicator.style.transform = `translateY(${-scrollTop * 0.6}px)`;

    // Canvas + vignette visibility
    if (scrollTop > heroHeight * 0.3) {
      canvasContainer.classList.add("visible");
      if (canvasVignette) canvasVignette.classList.add("visible");
    }

    // Frame scrubbing
    const progress = getScrollProgress();
    const frameIndex = Math.min(Math.floor(progress * FRAME_COUNT), FRAME_COUNT - 1);
    requestAnimationFrame(() => showFrame(frameIndex));

    // Pinned card system
    updateSections(progress);

    // Counter check
    if (window._checkCounters) window._checkCounters(progress);
  }

  // ── Resize ──
  function onResize() {
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    if (textures[currentFrame]) {
      updateUVs(textures[currentFrame]);
      renderer.render(scene, camera);
    }
  }

  // ── Smooth scroll for nav links ──
  document.querySelectorAll('a[href^="#"]').forEach(anchor => {
    anchor.addEventListener("click", (e) => {
      const target = document.querySelector(anchor.getAttribute("href"));
      if (target) {
        e.preventDefault();
        target.scrollIntoView({ behavior: "smooth" });
      }
    });
  });

  // ── Init ──
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onResize);
  loadAllFrames();
})();
