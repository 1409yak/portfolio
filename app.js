import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/* =========================================================
   Утилиты UI
   ========================================================= */

const dom = {
  categoriesWrapper: document.getElementById('categories'),
  categoriesLoading: document.getElementById('categories-loading'),
  filterBarWrap: document.getElementById('filter-bar-wrap'),
  filterBar: document.getElementById('filter-bar'),
  statCategories: document.getElementById('stat-categories'),
  statModels: document.getElementById('stat-models'),
  currentYear: document.getElementById('current-year'),
  toast: document.getElementById('toast'),

  modal: document.getElementById('viewer-modal'),
  viewerTitle: document.getElementById('viewer-title'),
  viewerSubtitle: document.getElementById('viewer-subtitle'),
  viewerBadge: document.getElementById('viewer-badge'),
  viewerStage: document.getElementById('viewer-stage'),
  viewerLoading: document.getElementById('viewer-loading'),
  viewerNotice: document.getElementById('viewer-notice'),
  viewerNoticeText: document.getElementById('viewer-notice-text'),

  animBar: document.getElementById('anim-bar'),
  animPlayBtn: document.getElementById('anim-play-btn'),
  animIconPlay: document.getElementById('anim-icon-play'),
  animIconPause: document.getElementById('anim-icon-pause'),
  animSelect: document.getElementById('anim-select'),

  btnAutoRotate: document.getElementById('btn-autorotate'),
  btnReset: document.getElementById('btn-reset'),
  btnGrid: document.getElementById('btn-grid'),
  btnWireframe: document.getElementById('btn-wireframe'),
  themeBtns: document.querySelectorAll('.theme-btn'),
};

const CUBE_SVG = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 2.5L20.5 7.25V16.75L12 21.5L3.5 16.75V7.25L12 2.5Z" />
    <path d="M12 21.5V12" />
    <path d="M20.5 7.25L12 12L3.5 7.25" />
  </svg>
`;

const ARROW_LEFT_SVG = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M15 18l-6-6 6-6" />
  </svg>
`;

const ARROW_RIGHT_SVG = `
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M9 18l6-6-6-6" />
  </svg>
`;

let toastTimer = null;

function showToast(message) {
  dom.toast.textContent = message;
  dom.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    dom.toast.hidden = true;
  }, 2600);
}

function getBadgeClass(badge = '') {
  const key = badge.toLowerCase();
  if (key.includes('anim')) return 'model-badge model-badge--animated';
  if (key.includes('weapon') || key.includes('оружие')) return 'model-badge model-badge--weapon';
  if (key.includes('prop') || key.includes('реквизит')) return 'model-badge model-badge--props';
  if (key.includes('env') || key.includes('окруж')) return 'model-badge model-badge--environment';
  if (key.includes('decor') || key.includes('декор')) return 'model-badge model-badge--decor';
  if (key.includes('tech') || key.includes('техн')) return 'model-badge model-badge--tech';
  return 'model-badge';
}

function escapeHtml(str = '') {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function pluralizeModels(count) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} модель`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} модели`;
  return `${count} моделей`;
}

function getModelUrl(model) {
  if (model.file) {
    return encodeURI(model.file);
  }
  const basePath = (model.path || '').replace(/\/+$/, '');
  return encodeURI(`${basePath}/model.glb`);
}

function getFallbackTexturePath(model, category) {
  return model.texture || category?.texture || null;
}

function createPlaceholderNode(title, isRendering = false) {
  const div = document.createElement('div');
  div.className = isRendering ? 'card-placeholder is-rendering' : 'card-placeholder';
  div.innerHTML = `
    <div class="placeholder-cube">${CUBE_SVG}</div>
    <div class="placeholder-label">${escapeHtml(title)}</div>
    <div class="placeholder-hint">${isRendering ? 'Рендер превью...' : '3D Preview'}</div>
  `;
  return div;
}

/* =========================================================
   Пиксель-арт фильтрация и опциональная внешняя текстура
   ========================================================= */

const textureLoader = new THREE.TextureLoader();

function loadExternalTexture(url) {
  return new Promise((resolve, reject) => {
    textureLoader.load(
      encodeURI(url),
      (tex) => {
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
        tex.generateMipmaps = false;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.flipY = false; // стандарт glTF
        tex.needsUpdate = true;
        resolve(tex);
      },
      undefined,
      reject
    );
  });
}

/**
 * Применяет Minecraft / Blockbench пиксельную фильтрацию ко всем текстурам модели
 * и корректно настраивает alphaTest для вырезанных пиксель-арт слоёв.
 * Если у материала отсутствует map и передана fallbackTexture, подставляет её.
 */
async function applyPixelArtMaterialFix(root, fallbackTexturePath = null, wireframe = false) {
  const colorTexKeys = ['map', 'emissiveMap'];
  const allTexKeys = [
    'map',
    'emissiveMap',
    'normalMap',
    'roughnessMap',
    'metalnessMap',
    'aoMap',
    'alphaMap',
    'bumpMap',
  ];

  let needsFallback = false;
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    mats.forEach((mat) => {
      if (!mat.map) needsFallback = true;
    });
  });

  let fallbackTex = null;
  if (needsFallback && fallbackTexturePath) {
    try {
      fallbackTex = await loadExternalTexture(fallbackTexturePath);
    } catch (err) {
      console.warn('Не удалось загрузить внешнюю текстуру:', fallbackTexturePath, err);
    }
  }

  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];

    materials.forEach((mat) => {
      if (!mat.map && fallbackTex) {
        mat.map = fallbackTex.clone();
        mat.map.needsUpdate = true;
      }

      allTexKeys.forEach((key) => {
        const tex = mat[key];
        if (!tex || !tex.isTexture) return;
        tex.magFilter = THREE.NearestFilter;
        tex.minFilter = THREE.NearestFilter;
        tex.generateMipmaps = false;
        if (colorTexKeys.includes(key)) {
          tex.colorSpace = THREE.SRGBColorSpace;
        }
        tex.needsUpdate = true;
      });

      if (mat.transparent && mat.opacity >= 0.99) {
        mat.alphaTest = 0.45;
        mat.depthWrite = true;
        mat.side = THREE.DoubleSide;
      } else if (mat.alphaTest > 0) {
        mat.depthWrite = true;
        mat.side = THREE.DoubleSide;
      }

      mat.wireframe = wireframe;
      mat.needsUpdate = true;
    });
  });

  if (fallbackTex) {
    fallbackTex.dispose();
  }
}

/* =========================================================
   Общий скрытый (offscreen) рендерер для превью карточек
   ========================================================= */

const snapshotCache = new Map();
const snapshotQueue = [];
let snapshotProcessing = false;
let offscreen = null;

function ensureOffscreenRenderer() {
  if (offscreen) return offscreen;

  const width = 512;
  const height = 384;

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
    powerPreference: 'default',
  });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();

  const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x1e293b, 1.2);
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.75);
  keyLight.position.set(6, 9, 7);
  const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.9);
  rimLight.position.set(-6, 4, -5);
  scene.add(hemiLight, keyLight, rimLight);

  const camera = new THREE.PerspectiveCamera(36, width / height, 0.05, 100);

  offscreen = {
    renderer,
    scene,
    camera,
    loader: new GLTFLoader(),
  };

  return offscreen;
}

function disposeOffscreenRenderer() {
  if (!offscreen) return;
  offscreen.scene.clear();
  offscreen.renderer.dispose();
  offscreen = null;
}

function enqueueSnapshot(model, category, previewWrap, title) {
  const modelUrl = getModelUrl(model);
  const fallbackTexture = getFallbackTexturePath(model, category);

  if (snapshotCache.has(modelUrl)) {
    const cachedUrl = snapshotCache.get(modelUrl);
    if (cachedUrl) {
      applySnapshotImage(previewWrap, cachedUrl, title);
    }
    return;
  }

  snapshotQueue.push({ modelUrl, fallbackTexture, previewWrap, title });
  if (!snapshotProcessing) {
    processSnapshotQueue();
  }
}

function applySnapshotImage(previewWrap, dataUrl, title) {
  const placeholder = previewWrap.querySelector('.card-placeholder');
  const img = document.createElement('img');
  img.src = dataUrl;
  img.alt = title || '3D модель';
  img.className = 'is-snapshot';
  img.decoding = 'async';

  if (placeholder) {
    placeholder.replaceWith(img);
  } else {
    previewWrap.insertBefore(img, previewWrap.firstChild);
  }
}

function loadGLTF(loader, url) {
  return new Promise((resolve, reject) => {
    loader.load(url, resolve, undefined, reject);
  });
}

async function processSnapshotQueue() {
  snapshotProcessing = true;
  const ctx = ensureOffscreenRenderer();

  while (snapshotQueue.length > 0) {
    const job = snapshotQueue.shift();
    const { modelUrl, fallbackTexture, previewWrap, title } = job;

    if (snapshotCache.has(modelUrl)) {
      const cached = snapshotCache.get(modelUrl);
      if (cached) applySnapshotImage(previewWrap, cached, title);
      continue;
    }

    let pivot = null;
    try {
      const gltf = await loadGLTF(ctx.loader, modelUrl);
      const root = gltf.scene;

      await applyPixelArtMaterialFix(root, fallbackTexture, false);

      pivot = new THREE.Group();
      pivot.add(root);
      ctx.scene.add(pivot);

      // Вычисляем Box3 и идеально вписываем модель в кадр под изометрическим ракурсом
      pivot.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const maxDim = Math.max(size.x, size.y, size.z, 0.001);
      const targetSize = 2.0;
      const scale = targetSize / maxDim;

      root.scale.setScalar(scale);
      root.position.set(-center.x * scale, -center.y * scale, -center.z * scale);

      const scaledSize = size.multiplyScalar(scale);
      const radius = Math.max(scaledSize.length() * 0.5, 0.8);
      const fovRad = THREE.MathUtils.degToRad(ctx.camera.fov);
      const dist = (radius / Math.sin(fovRad / 2)) * 0.96;

      // Изометрический 3/4 ракурс
      const dir = new THREE.Vector3(0.76, 0.5, 0.86).normalize();
      ctx.camera.position.copy(dir.multiplyScalar(dist));
      ctx.camera.lookAt(0, 0, 0);

      ctx.renderer.render(ctx.scene, ctx.camera);
      const dataUrl = ctx.renderer.domElement.toDataURL('image/png');

      snapshotCache.set(modelUrl, dataUrl);
      applySnapshotImage(previewWrap, dataUrl, title);
    } catch (err) {
      console.warn('Не удалось сгенерировать превью для', modelUrl, err);
      snapshotCache.set(modelUrl, null);
      const ph = previewWrap.querySelector('.card-placeholder');
      if (ph) {
        ph.classList.remove('is-rendering');
        const hint = ph.querySelector('.placeholder-hint');
        if (hint) hint.textContent = '3D Preview';
      }
    } finally {
      if (pivot) {
        ctx.scene.remove(pivot);
        disposeObjectTree(pivot);
      }
    }
  }

  disposeOffscreenRenderer();
  snapshotProcessing = false;
}

/* =========================================================
   Загрузка категорий, фильтрация по тегам и рендер секций
   ========================================================= */

let activeTagFilter = 'all';
const renderedSections = [];

function normalizeTag(tag) {
  return String(tag || '').trim().toLowerCase();
}

function collectUniqueTags(categories) {
  const seen = new Map();
  categories.forEach((cat) => {
    const catTags = Array.isArray(cat.tags) ? cat.tags : [];
    catTags.forEach((t) => {
      const key = normalizeTag(t);
      if (key && !seen.has(key)) seen.set(key, String(t).trim());
    });
    const models = Array.isArray(cat.models) ? cat.models : [];
    models.forEach((m) => {
      const mTags = Array.isArray(m.tags) ? m.tags : [];
      mTags.forEach((t) => {
        const key = normalizeTag(t);
        if (key && !seen.has(key)) seen.set(key, String(t).trim());
      });
    });
  });
  return Array.from(seen.values());
}

function buildFilterBar(tags) {
  if (!dom.filterBar || !dom.filterBarWrap || tags.length === 0) return;

  dom.filterBar.innerHTML = '';

  const allBtn = document.createElement('button');
  allBtn.type = 'button';
  allBtn.className = 'filter-chip is-active';
  allBtn.dataset.tag = 'all';
  allBtn.setAttribute('aria-pressed', 'true');
  allBtn.textContent = 'Все';
  allBtn.addEventListener('click', () => applyTagFilter('all'));
  dom.filterBar.appendChild(allBtn);

  tags.forEach((tag) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'filter-chip';
    btn.dataset.tag = normalizeTag(tag);
    btn.setAttribute('aria-pressed', 'false');
    btn.textContent = tag;
    btn.addEventListener('click', () => toggleTagFilter(tag));
    dom.filterBar.appendChild(btn);
  });

  dom.filterBarWrap.hidden = false;
}

function toggleTagFilter(tag) {
  const key = normalizeTag(tag);
  if (activeTagFilter === key) {
    applyTagFilter('all');
  } else {
    applyTagFilter(key);
  }
}

function applyTagFilter(tagKey) {
  activeTagFilter = tagKey || 'all';

  // Обновляем активную кнопку в верхней панели фильтров
  dom.filterBar?.querySelectorAll('.filter-chip').forEach((chip) => {
    const isActive = chip.dataset.tag === activeTagFilter;
    chip.classList.toggle('is-active', isActive);
    chip.setAttribute('aria-pressed', String(isActive));
  });

  // Фильтруем секции и карточки без пересоздания DOM (превью остаются в памяти)
  renderedSections.forEach((entry) => {
    const { section, categoryTagKeys, cards, countEl, tagButtons, track, updateArrows } = entry;
    const categoryMatches = activeTagFilter === 'all' || categoryTagKeys.has(activeTagFilter);

    let visibleCount = 0;
    cards.forEach(({ el, modelTagKeys }) => {
      const showCard = categoryMatches || modelTagKeys.has(activeTagFilter);
      el.hidden = !showCard;
      if (showCard) visibleCount++;
    });

    section.hidden = visibleCount === 0;
    if (countEl) countEl.textContent = pluralizeModels(visibleCount);

    tagButtons.forEach((btn) => {
      const isActive = activeTagFilter !== 'all' && btn.dataset.tag === activeTagFilter;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    });

    if (!section.hidden) {
      track.scrollLeft = 0;
      requestAnimationFrame(updateArrows);
    }
  });
}

async function loadCategories() {
  try {
    const response = await fetch('projects.json', { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    const categories = Array.isArray(data.categories) ? data.categories : [];

    dom.categoriesLoading?.remove();

    const totalModels = categories.reduce(
      (sum, c) => sum + (Array.isArray(c.models) ? c.models.length : 0),
      0
    );
    if (dom.statCategories) dom.statCategories.textContent = String(categories.length);
    if (dom.statModels) dom.statModels.textContent = String(totalModels);

    if (categories.length === 0) {
      dom.categoriesWrapper.innerHTML = `
        <div class="container">
          <div class="error-state">В файле <code>projects.json</code> пока нет категорий.</div>
        </div>
      `;
      return;
    }

    const uniqueTags = collectUniqueTags(categories);
    buildFilterBar(uniqueTags);

    renderedSections.length = 0;
    categories.forEach((category) => {
      const entry = buildCategorySection(category);
      renderedSections.push(entry);
      dom.categoriesWrapper.appendChild(entry.section);
    });
  } catch (err) {
    console.error('Не удалось загрузить projects.json:', err);
    dom.categoriesLoading?.remove();
    dom.categoriesWrapper.innerHTML = `
      <div class="container">
        <div class="error-state">
          Не удалось загрузить <code>projects.json</code>. Запустите сайт через локальный сервер (например, VS Code Live Server) или хостинг (GitHub Pages / Cloudflare Pages).
        </div>
      </div>
    `;
  }
}

function buildCategorySection(category) {
  const models = Array.isArray(category.models) ? category.models : [];
  const tags = Array.isArray(category.tags) ? category.tags : [];
  const categoryTagKeys = new Set(tags.map(normalizeTag).filter(Boolean));

  const section = document.createElement('section');
  section.className = 'project-section';
  section.id = `category-${category.id || category.title}`;

  const container = document.createElement('div');
  container.className = 'container';

  const header = document.createElement('div');
  header.className = 'project-header';

  const info = document.createElement('div');
  info.className = 'project-info';

  const metaRow = document.createElement('div');
  metaRow.className = 'project-meta-row';
  metaRow.innerHTML = `
    <span class="project-role">Категория</span>
    <span class="project-count">${pluralizeModels(models.length)}</span>
  `;
  const countEl = metaRow.querySelector('.project-count');
  info.appendChild(metaRow);

  const titleEl = document.createElement('h2');
  titleEl.className = 'project-title';
  titleEl.textContent = category.title;
  info.appendChild(titleEl);

  if (category.description) {
    const descEl = document.createElement('p');
    descEl.className = 'project-description';
    descEl.textContent = category.description;
    info.appendChild(descEl);
  }

  const tagButtons = [];
  if (tags.length > 0) {
    const tagsWrap = document.createElement('div');
    tagsWrap.className = 'project-tags';
    tags.forEach((tag) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tag-pill';
      btn.dataset.tag = normalizeTag(tag);
      btn.setAttribute('aria-pressed', 'false');
      btn.title = `Фильтровать по тегу «${tag}»`;
      btn.textContent = tag;
      btn.addEventListener('click', () => toggleTagFilter(tag));
      tagsWrap.appendChild(btn);
      tagButtons.push(btn);
    });
    info.appendChild(tagsWrap);
  }

  const controls = document.createElement('div');
  controls.className = 'carousel-controls';
  controls.innerHTML = `
    <button type="button" class="arrow-btn" data-dir="prev" aria-label="Прокрутить влево" title="Влево">${ARROW_LEFT_SVG}</button>
    <button type="button" class="arrow-btn" data-dir="next" aria-label="Прокрутить вправо" title="Вправо">${ARROW_RIGHT_SVG}</button>
  `;

  header.appendChild(info);
  header.appendChild(controls);

  const viewport = document.createElement('div');
  viewport.className = 'carousel-viewport';

  const track = document.createElement('div');
  track.className = 'carousel-track';

  const cards = models.map((model) => {
    const el = buildModelCard(model, category);
    track.appendChild(el);
    const modelTagKeys = new Set(
      (Array.isArray(model.tags) ? model.tags : []).map(normalizeTag).filter(Boolean)
    );
    return { el, modelTagKeys };
  });

  viewport.appendChild(track);
  container.appendChild(header);
  container.appendChild(viewport);
  section.appendChild(container);

  const updateArrows = setupCarousel(
    track,
    controls.querySelector('[data-dir="prev"]'),
    controls.querySelector('[data-dir="next"]')
  );

  return { section, categoryTagKeys, cards, countEl, tagButtons, track, updateArrows };
}

function buildModelCard(model, category) {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'model-card';
  card.setAttribute('aria-label', `Открыть ${model.title} в 3D`);

  const previewWrap = document.createElement('div');
  previewWrap.className = 'card-preview';

  if (model.badge) {
    const badge = document.createElement('span');
    badge.className = getBadgeClass(model.badge);
    badge.textContent = model.badge;
    previewWrap.appendChild(badge);
  }

  // Если указано явное превью — загружаем его (с encodeURI), иначе рендерим снимок из .glb
  if (model.preview) {
    const img = document.createElement('img');
    img.alt = model.title || '3D модель';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.src = encodeURI(model.preview);
    img.addEventListener('error', () => {
      img.remove();
      previewWrap.insertBefore(createPlaceholderNode(model.title, true), previewWrap.firstChild);
      enqueueSnapshot(model, category, previewWrap, model.title);
    });
    previewWrap.appendChild(img);
  } else {
    previewWrap.insertBefore(createPlaceholderNode(model.title, true), previewWrap.firstChild);
    enqueueSnapshot(model, category, previewWrap, model.title);
  }

  const overlay = document.createElement('div');
  overlay.className = 'card-hover-overlay';
  overlay.innerHTML = `
    <span class="open-3d-pill">
      ${CUBE_SVG}
      <span>Открыть в 3D</span>
    </span>
  `;
  previewWrap.appendChild(overlay);

  const body = document.createElement('div');
  body.className = 'card-body';
  body.innerHTML = `
    ${model.category ? `<span class="card-category">${escapeHtml(model.category)}</span>` : ''}
    <h3 class="card-title">${escapeHtml(model.title)}</h3>
    ${model.description ? `<p class="card-desc">${escapeHtml(model.description)}</p>` : ''}
  `;

  card.appendChild(previewWrap);
  card.appendChild(body);

  card.addEventListener('click', (e) => {
    if (card.closest('.carousel-track')?.dataset.dragged === 'true') {
      e.preventDefault();
      return;
    }
    openViewer(model, category);
  });

  return card;
}

/* =========================================================
   Горизонтальная карусель (стрелки + drag мышью + swipe)
   ========================================================= */

function setupCarousel(track, prevBtn, nextBtn) {
  const updateArrows = () => {
    const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
    prevBtn.disabled = track.scrollLeft <= 2;
    nextBtn.disabled = track.scrollLeft >= maxScroll - 2;
  };

  const getStep = () => {
    const firstCard = track.querySelector('.model-card');
    if (!firstCard) return 340;
    const gap = parseFloat(getComputedStyle(track).gap) || 20;
    return firstCard.getBoundingClientRect().width + gap;
  };

  prevBtn.addEventListener('click', () => {
    track.scrollBy({ left: -getStep(), behavior: 'smooth' });
  });

  nextBtn.addEventListener('click', () => {
    track.scrollBy({ left: getStep(), behavior: 'smooth' });
  });

  track.addEventListener('scroll', updateArrows, { passive: true });
  window.addEventListener('resize', updateArrows);

  let isDown = false;
  let startX = 0;
  let startScrollLeft = 0;
  let moved = false;

  track.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    isDown = true;
    moved = false;
    startX = e.clientX;
    startScrollLeft = track.scrollLeft;
    track.dataset.dragged = 'false';
    track.classList.add('is-dragging');
  });

  window.addEventListener('pointermove', (e) => {
    if (!isDown) return;
    const dx = e.clientX - startX;
    if (Math.abs(dx) > 6) moved = true;
    track.scrollLeft = startScrollLeft - dx;
  });

  const endDrag = () => {
    if (!isDown) return;
    isDown = false;
    track.classList.remove('is-dragging');
    if (moved) {
      track.dataset.dragged = 'true';
      setTimeout(() => {
        track.dataset.dragged = 'false';
      }, 60);
    }
  };

  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  requestAnimationFrame(updateArrows);
  return updateArrows;
}

/* =========================================================
   Копирование контакта (Discord)
   ========================================================= */

document.querySelectorAll('[data-copy]').forEach((btn) => {
  btn.addEventListener('click', async () => {
    const text = btn.getAttribute('data-copy');
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      showToast(`Ник Discord скопирован: ${text}`);
    } catch {
      showToast(`Ник Discord: ${text}`);
    }
  });
});

/* =========================================================
   Интерактивный 3D-просмотрщик (Three.js)
   ========================================================= */

const LIGHTING_PRESETS = {
  studio: {
    bg: 0x0c0e14,
    hemiSky: 0xdbeafe,
    hemiGround: 0x1e293b,
    hemiInt: 0.95,
    keyColor: 0xffffff,
    keyInt: 1.55,
    keyPos: [6, 9, 7],
    rimColor: 0x38bdf8,
    rimInt: 0.85,
    rimPos: [-6, 4, -6],
    gridMain: 0x334155,
    gridSub: 0x1e293b,
    exposure: 1.05,
  },
  day: {
    bg: 0xdce7f3,
    hemiSky: 0xffffff,
    hemiGround: 0x94a3b8,
    hemiInt: 1.35,
    keyColor: 0xfffbeb,
    keyInt: 1.9,
    keyPos: [8, 12, 6],
    rimColor: 0x93c5fd,
    rimInt: 0.55,
    rimPos: [-5, 5, -5],
    gridMain: 0x64748b,
    gridSub: 0x94a3b8,
    exposure: 1.0,
  },
  sunset: {
    bg: 0x20151c,
    hemiSky: 0xfdba74,
    hemiGround: 0x311828,
    hemiInt: 0.95,
    keyColor: 0xffb36b,
    keyInt: 2.0,
    keyPos: [9, 4.5, 5],
    rimColor: 0x818cf8,
    rimInt: 0.9,
    rimPos: [-6, 6, -5],
    gridMain: 0x6d4558,
    gridSub: 0x3b2430,
    exposure: 1.08,
  },
};

const viewerState = {
  isOpen: false,
  sessionToken: 0,
  rafId: null,
  renderer: null,
  scene: null,
  camera: null,
  controls: null,
  resizeObserver: null,
  clock: null,

  modelRoot: null,
  gridHelper: null,
  hemiLight: null,
  keyLight: null,
  rimLight: null,

  mixer: null,
  actions: [],
  activeAction: null,
  isPlaying: true,

  autoRotate: true,
  showGrid: true,
  wireframe: false,
  lighting: 'studio',

  initialCamPos: new THREE.Vector3(3.6, 2.4, 3.6),
  initialTarget: new THREE.Vector3(0, 1.0, 0),
};

function openViewer(model, category) {
  closeViewer(true);

  const token = ++viewerState.sessionToken;
  viewerState.isOpen = true;

  dom.viewerTitle.textContent = model.title || '3D-модель';
  dom.viewerSubtitle.textContent = [category?.title, model.description]
    .filter(Boolean)
    .join(' · ');

  if (model.badge) {
    dom.viewerBadge.textContent = model.badge;
    dom.viewerBadge.className = getBadgeClass(model.badge);
    dom.viewerBadge.hidden = false;
  } else {
    dom.viewerBadge.hidden = true;
  }

  dom.viewerNotice.hidden = true;
  dom.animBar.hidden = true;
  dom.viewerLoading.hidden = false;

  viewerState.autoRotate = true;
  viewerState.showGrid = true;
  viewerState.wireframe = false;
  viewerState.isPlaying = true;
  syncViewerButtons();

  dom.modal.hidden = false;
  document.body.classList.add('modal-open');

  initThreeScene();
  applyLightingPreset(viewerState.lighting);

  const modelUrl = getModelUrl(model);
  const fallbackTexture = getFallbackTexturePath(model, category);
  const loader = new GLTFLoader();

  loader.load(
    modelUrl,
    async (gltf) => {
      if (token !== viewerState.sessionToken || !viewerState.isOpen) {
        disposeObjectTree(gltf.scene);
        return;
      }
      await applyPixelArtMaterialFix(gltf.scene, fallbackTexture, viewerState.wireframe);
      if (token !== viewerState.sessionToken || !viewerState.isOpen) {
        disposeObjectTree(gltf.scene);
        return;
      }
      dom.viewerLoading.hidden = true;
      setupLoadedModel(gltf.scene, gltf.animations || []);
    },
    undefined,
    (err) => {
      console.error('Ошибка загрузки модели:', modelUrl, err);
      if (token !== viewerState.sessionToken || !viewerState.isOpen) return;
      dom.viewerLoading.hidden = true;
      dom.viewerNoticeText.textContent = `Не удалось загрузить файл модели: ${model.file || modelUrl}`;
      dom.viewerNotice.hidden = false;
    }
  );
}

function initThreeScene() {
  const width = dom.viewerStage.clientWidth || 800;
  const height = dom.viewerStage.clientHeight || 500;

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(42, width / height, 0.05, 100);
  camera.position.copy(viewerState.initialCamPos);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  dom.viewerStage.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  controls.autoRotate = viewerState.autoRotate;
  controls.autoRotateSpeed = 1.6;
  controls.minDistance = 0.8;
  controls.maxDistance = 18;
  controls.maxPolarAngle = Math.PI * 0.92;
  controls.target.copy(viewerState.initialTarget);
  controls.update();

  const hemiLight = new THREE.HemisphereLight(0xffffff, 0x1e293b, 1.0);
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
  keyLight.position.set(6, 9, 7);
  const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.85);
  rimLight.position.set(-6, 4, -6);

  scene.add(hemiLight, keyLight, rimLight);

  const gridHelper = new THREE.GridHelper(10, 20, 0x334155, 0x1e293b);
  gridHelper.visible = viewerState.showGrid;
  scene.add(gridHelper);

  const ro = new ResizeObserver(() => {
    if (!viewerState.renderer || !viewerState.camera) return;
    const w = dom.viewerStage.clientWidth;
    const h = dom.viewerStage.clientHeight;
    if (w === 0 || h === 0) return;
    viewerState.camera.aspect = w / h;
    viewerState.camera.updateProjectionMatrix();
    viewerState.renderer.setSize(w, h);
  });
  ro.observe(dom.viewerStage);

  viewerState.scene = scene;
  viewerState.camera = camera;
  viewerState.renderer = renderer;
  viewerState.controls = controls;
  viewerState.resizeObserver = ro;
  viewerState.hemiLight = hemiLight;
  viewerState.keyLight = keyLight;
  viewerState.rimLight = rimLight;
  viewerState.gridHelper = gridHelper;
  viewerState.clock = new THREE.Clock();

  const animate = () => {
    if (!viewerState.isOpen) return;
    viewerState.rafId = requestAnimationFrame(animate);

    const delta = Math.min(viewerState.clock.getDelta(), 0.1);
    if (viewerState.mixer && viewerState.isPlaying) {
      viewerState.mixer.update(delta);
    }

    viewerState.controls?.update();
    viewerState.renderer?.render(viewerState.scene, viewerState.camera);
  };

  animate();
}

function setupLoadedModel(root, animations) {
  if (!viewerState.scene) return;

  const pivot = new THREE.Group();
  pivot.add(root);
  viewerState.scene.add(pivot);
  viewerState.modelRoot = pivot;

  pivot.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const targetSize = 2.6;
  const scale = targetSize / maxDim;

  root.scale.setScalar(scale);
  root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);

  const scaledHeight = size.y * scale;
  const target = new THREE.Vector3(0, scaledHeight * 0.48, 0);
  const fovRad = THREE.MathUtils.degToRad(viewerState.camera.fov);
  const fitHeightDist = (targetSize * 0.85) / (2 * Math.tan(fovRad / 2));
  const dist = Math.max(fitHeightDist * 1.45, 3.2);

  viewerState.initialTarget.copy(target);
  viewerState.initialCamPos.set(dist * 0.82, target.y + dist * 0.45, dist * 0.88);
  resetCamera();

  if (animations && animations.length > 0) {
    setupAnimations(root, animations);
  }
}

function setupAnimations(root, animations) {
  const mixer = new THREE.AnimationMixer(root);
  viewerState.mixer = mixer;
  viewerState.actions = animations.map((clip) => mixer.clipAction(clip));

  dom.animSelect.innerHTML = '';
  animations.forEach((clip, idx) => {
    const opt = document.createElement('option');
    opt.value = String(idx);
    opt.textContent = clip.name || `Animation ${idx + 1}`;
    dom.animSelect.appendChild(opt);
  });

  playAnimationAt(0);
  viewerState.isPlaying = true;
  syncAnimIcons();
  dom.animBar.hidden = false;
}

function playAnimationAt(index) {
  const next = viewerState.actions[index];
  if (!next) return;
  if (viewerState.activeAction && viewerState.activeAction !== next) {
    viewerState.activeAction.fadeOut(0.2);
  }
  next.reset().fadeIn(0.2).play();
  viewerState.activeAction = next;
}

function resetCamera() {
  if (!viewerState.camera || !viewerState.controls) return;
  viewerState.camera.position.copy(viewerState.initialCamPos);
  viewerState.controls.target.copy(viewerState.initialTarget);
  viewerState.controls.update();
}

function applyLightingPreset(name) {
  const preset = LIGHTING_PRESETS[name] || LIGHTING_PRESETS.studio;
  viewerState.lighting = name;

  if (viewerState.scene) {
    viewerState.scene.background = new THREE.Color(preset.bg);
  }
  if (viewerState.renderer) {
    viewerState.renderer.toneMappingExposure = preset.exposure;
  }
  if (viewerState.hemiLight) {
    viewerState.hemiLight.color.setHex(preset.hemiSky);
    viewerState.hemiLight.groundColor.setHex(preset.hemiGround);
    viewerState.hemiLight.intensity = preset.hemiInt;
  }
  if (viewerState.keyLight) {
    viewerState.keyLight.color.setHex(preset.keyColor);
    viewerState.keyLight.intensity = preset.keyInt;
    viewerState.keyLight.position.set(...preset.keyPos);
  }
  if (viewerState.rimLight) {
    viewerState.rimLight.color.setHex(preset.rimColor);
    viewerState.rimLight.intensity = preset.rimInt;
    viewerState.rimLight.position.set(...preset.rimPos);
  }

  if (viewerState.scene && viewerState.gridHelper) {
    viewerState.scene.remove(viewerState.gridHelper);
    viewerState.gridHelper.geometry.dispose();
    if (Array.isArray(viewerState.gridHelper.material)) {
      viewerState.gridHelper.material.forEach((m) => m.dispose());
    } else {
      viewerState.gridHelper.material.dispose();
    }
    const newGrid = new THREE.GridHelper(10, 20, preset.gridMain, preset.gridSub);
    newGrid.visible = viewerState.showGrid;
    viewerState.scene.add(newGrid);
    viewerState.gridHelper = newGrid;
  }

  dom.themeBtns.forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.lighting === name);
  });
}

function syncViewerButtons() {
  dom.btnAutoRotate.setAttribute('aria-pressed', String(viewerState.autoRotate));
  dom.btnGrid.setAttribute('aria-pressed', String(viewerState.showGrid));
  dom.btnWireframe.setAttribute('aria-pressed', String(viewerState.wireframe));
}

function syncAnimIcons() {
  dom.animIconPlay.hidden = viewerState.isPlaying;
  dom.animIconPause.hidden = !viewerState.isPlaying;
}

function disposeObjectTree(object) {
  if (!object) return;
  object.traverse((node) => {
    if (node.geometry) {
      node.geometry.dispose();
    }
    if (node.material) {
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      mats.forEach((mat) => {
        Object.keys(mat).forEach((key) => {
          const val = mat[key];
          if (val && val.isTexture) {
            val.dispose();
          }
        });
        mat.dispose();
      });
    }
  });
}

function closeViewer(silent = false) {
  viewerState.sessionToken++;
  viewerState.isOpen = false;

  if (viewerState.rafId !== null) {
    cancelAnimationFrame(viewerState.rafId);
    viewerState.rafId = null;
  }

  if (viewerState.mixer) {
    viewerState.mixer.stopAllAction();
    viewerState.mixer = null;
  }
  viewerState.actions = [];
  viewerState.activeAction = null;

  if (viewerState.resizeObserver) {
    viewerState.resizeObserver.disconnect();
    viewerState.resizeObserver = null;
  }

  if (viewerState.controls) {
    viewerState.controls.dispose();
    viewerState.controls = null;
  }

  if (viewerState.scene) {
    disposeObjectTree(viewerState.scene);
    viewerState.scene.clear();
    viewerState.scene = null;
  }

  if (viewerState.renderer) {
    viewerState.renderer.domElement.remove();
    viewerState.renderer.dispose();
    viewerState.renderer = null;
  }

  viewerState.modelRoot = null;
  viewerState.gridHelper = null;
  viewerState.hemiLight = null;
  viewerState.keyLight = null;
  viewerState.rimLight = null;

  if (!silent) {
    dom.modal.hidden = true;
    document.body.classList.remove('modal-open');
  }
}

/* ---------- Обработчики кнопок вьюера ---------- */

document.querySelectorAll('[data-close-viewer]').forEach((el) => {
  el.addEventListener('click', () => closeViewer());
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && viewerState.isOpen) {
    closeViewer();
  }
});

dom.btnAutoRotate.addEventListener('click', () => {
  viewerState.autoRotate = !viewerState.autoRotate;
  if (viewerState.controls) viewerState.controls.autoRotate = viewerState.autoRotate;
  syncViewerButtons();
});

dom.btnReset.addEventListener('click', () => resetCamera());

dom.btnGrid.addEventListener('click', () => {
  viewerState.showGrid = !viewerState.showGrid;
  if (viewerState.gridHelper) viewerState.gridHelper.visible = viewerState.showGrid;
  syncViewerButtons();
});

dom.btnWireframe.addEventListener('click', () => {
  viewerState.wireframe = !viewerState.wireframe;
  if (viewerState.modelRoot) {
    viewerState.modelRoot.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        m.wireframe = viewerState.wireframe;
      });
    });
  }
  syncViewerButtons();
});

dom.themeBtns.forEach((btn) => {
  btn.addEventListener('click', () => applyLightingPreset(btn.dataset.lighting));
});

dom.animPlayBtn.addEventListener('click', () => {
  viewerState.isPlaying = !viewerState.isPlaying;
  syncAnimIcons();
});

dom.animSelect.addEventListener('change', (e) => {
  const idx = parseInt(e.target.value, 10);
  playAnimationAt(Number.isFinite(idx) ? idx : 0);
  viewerState.isPlaying = true;
  syncAnimIcons();
});

/* =========================================================
   Инициализация
   ========================================================= */

if (dom.currentYear) {
  dom.currentYear.textContent = String(new Date().getFullYear());
}

loadCategories();
