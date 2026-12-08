export const ANIMATION_CATALOG = [
  // TEXT-SPECIFIC IN Animations
  { id: 'textPopBounce', cat: 'in', target: 'text', label: 'Pop Teks', animClass: 'mf-anim-bounce-in', color: '#a3ff12' },
  { id: 'textSlideUpFade', cat: 'in', target: 'text', label: 'Muncul Bawah', animClass: 'mf-anim-slide-up', color: '#69f0ae' },
  { id: 'textSlideLeftIn', cat: 'in', target: 'text', label: 'Masuk Kiri', animClass: 'mf-anim-slide-left', color: '#beff52' },
  { id: 'textSlideRightIn', cat: 'in', target: 'text', label: 'Masuk Kanan', animClass: 'mf-anim-slide-right', color: '#d4ff7a' },
  { id: 'textZoomFocus', cat: 'in', target: 'text', label: 'Fokus Teks', animClass: 'mf-anim-zoom-in', color: '#ffab40' },
  { id: 'textTypeReveal', cat: 'in', target: 'text', label: 'Kilap Masuk', animClass: 'mf-anim-fade-in', color: '#a78bfa' },
  { id: 'textDropBounce', cat: 'in', target: 'text', label: 'Jatuh Mantul', animClass: 'mf-anim-drop-bounce', color: '#f472b6' },
  { id: 'textFlipUp3D', cat: 'in', target: 'text', label: 'Lipat 3D', animClass: 'mf-anim-flip-up', color: '#7c4dff' },
  { id: 'textElasticPop', cat: 'in', target: 'text', label: 'Elastis Pop', animClass: 'mf-anim-elastic-pop', color: '#ffd740' },

  // TEXT-SPECIFIC OUT Animations
  { id: 'textFadeDown', cat: 'out', target: 'text', label: 'Turun Pudar', animClass: 'mf-anim-slide-out-d', color: '#69f0ae' },
  { id: 'textFadeUpOut', cat: 'out', target: 'text', label: 'Naik Pudar', animClass: 'mf-anim-slide-out-u', color: '#a3ff12' },
  { id: 'textSlideLeftOut', cat: 'out', target: 'text', label: 'Geser Kiri', animClass: 'mf-anim-slide-out-l', color: '#beff52' },
  { id: 'textSlideRightOut', cat: 'out', target: 'text', label: 'Geser Kanan', animClass: 'mf-anim-slide-out-r', color: '#d4ff7a' },
  { id: 'textZoomFadeOut', cat: 'out', target: 'text', label: 'Kecil Pudar', animClass: 'mf-anim-zoom-out', color: '#ffab40' },
  { id: 'textZoomBurstOut', cat: 'out', target: 'text', label: 'Ledak Zoom', animClass: 'mf-anim-zoom-burst-out', color: '#fb7185' },
  { id: 'textFlipDown3D', cat: 'out', target: 'text', label: 'Lipat 3D Out', animClass: 'mf-anim-flip-down', color: '#7c4dff' },
  { id: 'textShrinkSpinOut', cat: 'out', target: 'text', label: 'Putar Kecil', animClass: 'mf-anim-spin-out', color: '#b388ff' },

  // TEXT-SPECIFIC COMBO Animations
  { id: 'textPulseGlow', cat: 'combo', target: 'text', label: 'Denyut Teks', animClass: 'mf-anim-pulse', color: '#a3ff12' },
  { id: 'textWaveFloat', cat: 'combo', target: 'text', label: 'Ayun Teks', animClass: 'mf-anim-swing', color: '#f472b6' },
  { id: 'textWiggle', cat: 'combo', target: 'text', label: 'Getar Teks', animClass: 'mf-anim-shake', color: '#ff5252' },
  { id: 'textFloatBob', cat: 'combo', target: 'text', label: 'Melayang', animClass: 'mf-anim-float-bob', color: '#34d399' },
  { id: 'textFlipCard3D', cat: 'combo', target: 'text', label: 'Ayun 3D', animClass: 'mf-anim-float3d', color: '#a78bfa' },

  // TEXT-SPECIFIC MULTI-STAGE SEQUENCE Animations
  { id: 'textSeqHeadlineDrop', cat: 'in', target: 'text', label: 'Headline Multi', animClass: 'mf-anim-drop-bounce', color: '#38bdf8', multiStage: true },
  { id: 'textSeqPopFlipOut', cat: 'out', target: 'text', label: 'Pop Lipat Out', animClass: 'mf-anim-flip-down', color: '#fb7185', multiStage: true },
  { id: 'textSeqCinemaReveal', cat: 'combo', target: 'text', label: 'Sinema Multi', animClass: 'mf-anim-float3d', color: '#a78bfa', multiStage: true },

  // SHARED / VIDEO & IMAGE ITEM IN Animations
  { id: 'fadeIn', cat: 'in', target: 'all', label: 'Fade In', animClass: 'mf-anim-fade-in', color: '#a3ff12' },
  { id: 'slideInLeft', cat: 'in', target: 'all', label: 'Slide Left', animClass: 'mf-anim-slide-left', color: '#beff52' },
  { id: 'slideInRight', cat: 'in', target: 'all', label: 'Slide Right', animClass: 'mf-anim-slide-right', color: '#beff52' },
  { id: 'slideInUp', cat: 'in', target: 'visual', label: 'Slide Up', animClass: 'mf-anim-slide-up', color: '#69f0ae' },
  { id: 'slideInDown', cat: 'in', target: 'all', label: 'Slide Down', animClass: 'mf-anim-slide-down', color: '#69f0ae' },
  { id: 'diagSlideIn', cat: 'in', target: 'visual', label: 'Geser Serong', animClass: 'mf-anim-diag-in', color: '#76d900' },
  { id: 'zoomIn', cat: 'in', target: 'visual', label: 'Zoom In', animClass: 'mf-anim-zoom-in', color: '#ffab40' },
  { id: 'zoomCrashIn', cat: 'in', target: 'visual', label: 'Zoom Hantam', animClass: 'mf-anim-zoom-crash-in', color: '#fb7185' },
  { id: 'bounceIn', cat: 'in', target: 'visual', label: 'Bounce In', animClass: 'mf-anim-bounce-in', color: '#ff4081' },
  { id: 'rubberIn', cat: 'in', target: 'visual', label: 'Karet Kenyal', animClass: 'mf-anim-rubber-in', color: '#f59e0b' },
  { id: 'spinIn', cat: 'in', target: 'all', label: 'Spin In', animClass: 'mf-anim-spin-in', color: '#b388ff' },
  { id: 'tilt3DIn', cat: 'in', target: 'visual', label: 'Flip 3D In', animClass: 'mf-anim-flip-y-in', color: '#7c4dff' },
  { id: 'swingIn', cat: 'in', target: 'visual', label: 'Ayun Masuk', animClass: 'mf-anim-swing-in', color: '#a3ff12' },
  { id: 'popUp', cat: 'in', target: 'all', label: 'Pop Up', animClass: 'mf-anim-pop-up', color: '#ffd740' },
  { id: 'seqDramaticStage', cat: 'in', target: 'all', label: 'Masuk Beruntun', animClass: 'mf-anim-diag-in', color: '#38bdf8', multiStage: true },
  { id: 'seqSlidePopLock', cat: 'in', target: 'visual', label: 'Geser & Kunci', animClass: 'mf-anim-rubber-in', color: '#a3ff12', multiStage: true },
  // 10 NEW IN Animations (Particle + 3D + Dynamic) for Text, Image, Video, Shape, Sticker
  { id: 'sparkBurstIn', cat: 'in', target: 'all', label: 'Percikan Masuk', animClass: 'mf-anim-spark-burst-in', color: '#facc15' },
  { id: 'stardustRiseIn', cat: 'in', target: 'all', label: 'Bintang Naik', animClass: 'mf-anim-stardust-rise-in', color: '#38bdf8' },
  { id: 'flipCardX3DIn', cat: 'in', target: 'all', label: 'Kartu 3D X In', animClass: 'mf-anim-flip-card-x-in', color: '#818cf8' },
  { id: 'doorSwing3DIn', cat: 'in', target: 'all', label: 'Pintu 3D In', animClass: 'mf-anim-door-swing-in', color: '#a78bfa' },
  { id: 'vortexSpiralIn', cat: 'in', target: 'all', label: 'Pusaran 3D In', animClass: 'mf-anim-vortex-spiral-in', color: '#22d3ee' },
  { id: 'glitchFlickerIn', cat: 'in', target: 'all', label: 'Glitch Kilat In', animClass: 'mf-anim-glitch-flicker-in', color: '#f43f5e' },
  { id: 'elasticDropIn', cat: 'in', target: 'all', label: 'Jatuh Membal', animClass: 'mf-anim-elastic-drop-in', color: '#34d399' },
  { id: 'depthZoom3DIn', cat: 'in', target: 'all', label: 'Terbang Maju 3D', animClass: 'mf-anim-depth-zoom-in', color: '#a3ff12' },
  { id: 'cometTrailIn', cat: 'in', target: 'all', label: 'Jejak Komet In', animClass: 'mf-anim-comet-trail-in', color: '#fb923c' },
  { id: 'rollTumble3DIn', cat: 'in', target: 'all', label: 'Guling 3D In', animClass: 'mf-anim-roll-tumble-in', color: '#c084fc' },

  // SHARED / VIDEO & IMAGE ITEM OUT Animations
  { id: 'fadeOut', cat: 'out', target: 'all', label: 'Fade Out', animClass: 'mf-anim-fade-out', color: '#a3ff12' },
  { id: 'slideOutLeft', cat: 'out', target: 'all', label: 'Slide Out L', animClass: 'mf-anim-slide-out-l', color: '#beff52' },
  { id: 'slideOutRight', cat: 'out', target: 'all', label: 'Slide Out R', animClass: 'mf-anim-slide-out-r', color: '#beff52' },
  { id: 'slideOutUp', cat: 'out', target: 'visual', label: 'Slide Up Out', animClass: 'mf-anim-slide-out-u', color: '#a3ff12' },
  { id: 'slideOutDown', cat: 'out', target: 'visual', label: 'Drop Out', animClass: 'mf-anim-slide-out-d', color: '#69f0ae' },
  { id: 'zoomOut', cat: 'out', target: 'visual', label: 'Zoom Out', animClass: 'mf-anim-zoom-out', color: '#ffab40' },
  { id: 'zoomCrashOut', cat: 'out', target: 'visual', label: 'Zoom Keluar', animClass: 'mf-anim-zoom-burst-out', color: '#fb7185' },
  { id: 'shrinkBounceOut', cat: 'out', target: 'visual', label: 'Kecil Mantul', animClass: 'mf-anim-shrink-bounce-out', color: '#f472b6' },
  { id: 'spinOut', cat: 'out', target: 'all', label: 'Spin Out', animClass: 'mf-anim-spin-out', color: '#b388ff' },
  { id: 'tilt3DOut', cat: 'out', target: 'visual', label: 'Flip 3D Out', animClass: 'mf-anim-flip-y-out', color: '#7c4dff' },
  { id: 'swingOut', cat: 'out', target: 'visual', label: 'Ayun Keluar', animClass: 'mf-anim-swing-out', color: '#d4ff7a' },
  { id: 'seqWhipBounceOut', cat: 'out', target: 'all', label: 'Keluar Beruntun', animClass: 'mf-anim-shrink-bounce-out', color: '#fb7185', multiStage: true },
  // 10 NEW OUT Animations (Particle + 3D + Dynamic) for Text, Image, Video, Shape, Sticker
  { id: 'shatterParticleOut', cat: 'out', target: 'all', label: 'Hancur Partikel', animClass: 'mf-anim-shatter-out', color: '#facc15' },
  { id: 'emberDissolveOut', cat: 'out', target: 'all', label: 'Debu Bara Out', animClass: 'mf-anim-ember-dissolve-out', color: '#fb923c' },
  { id: 'flipCardX3DOut', cat: 'out', target: 'all', label: 'Kartu 3D X Out', animClass: 'mf-anim-flip-card-x-out', color: '#818cf8' },
  { id: 'doorSwing3DOut', cat: 'out', target: 'all', label: 'Pintu 3D Out', animClass: 'mf-anim-door-swing-out', color: '#a78bfa' },
  { id: 'vortexSuckOut', cat: 'out', target: 'all', label: 'Hisap Pusaran', animClass: 'mf-anim-vortex-suck-out', color: '#22d3ee' },
  { id: 'glitchVanishOut', cat: 'out', target: 'all', label: 'Glitch Hilang', animClass: 'mf-anim-glitch-vanish-out', color: '#f43f5e' },
  { id: 'blackHolePullOut', cat: 'out', target: 'all', label: 'Lubang Hitam', animClass: 'mf-anim-blackhole-pull-out', color: '#9333ea' },
  { id: 'depthFlyAway3DOut', cat: 'out', target: 'all', label: 'Terbang Jauh 3D', animClass: 'mf-anim-depth-flyaway-out', color: '#a3ff12' },
  { id: 'meteorDropOut', cat: 'out', target: 'all', label: 'Meteor Jatuh', animClass: 'mf-anim-meteor-drop-out', color: '#f97316' },
  { id: 'rollTumble3DOut', cat: 'out', target: 'all', label: 'Guling 3D Out', animClass: 'mf-anim-roll-tumble-out', color: '#c084fc' },

  // SHARED / VIDEO & IMAGE ITEM COMBO / LOOP Animations
  { id: 'bounce', cat: 'combo', target: 'all', label: 'Bounce Pop', animClass: 'mf-anim-bounce', color: '#ff4081' },
  { id: 'shake', cat: 'combo', target: 'visual', label: 'Camera Shake', animClass: 'mf-anim-shake', color: '#ff5252' },
  { id: 'pulseLoop', cat: 'combo', target: 'visual', label: 'Heartbeat', animClass: 'mf-anim-pulse', color: '#a3ff12' },
  { id: 'swing', cat: 'combo', target: 'visual', label: 'Pendulum', animClass: 'mf-anim-swing', color: '#ffab40' },
  { id: 'kenBurnsZoom', cat: 'combo', target: 'visual', label: 'Ken Burns', animClass: 'mf-anim-ken-burns', color: '#34d399' },
  { id: 'swayFloat', cat: 'combo', target: 'visual', label: 'Goyang Halus', animClass: 'mf-anim-float-bob', color: '#a3ff12' },
  { id: 'bounceFallLoop', cat: 'combo', target: 'visual', label: 'Lompat Beat', animClass: 'mf-anim-bounce-loop', color: '#f59e0b' },
  { id: 'float3D', cat: 'combo', target: 'all', label: '3D Float', animClass: 'mf-anim-float3d', color: '#7c4dff' },
  { id: 'rotate360', cat: 'combo', target: 'all', label: 'Spin 360°', animClass: 'mf-anim-spin-360', color: '#69f0ae' },
  { id: 'seqHeroShowcase', cat: 'combo', target: 'visual', label: 'Showcase Multi', animClass: 'mf-anim-float3d', color: '#38bdf8', multiStage: true },
  // 10 NEW LOOP Animations (Particle + 3D + Dynamic) for Text, Image, Video, Shape, Sticker
  { id: 'particleOrbitLoop', cat: 'combo', target: 'all', label: 'Orbit Partikel', animClass: 'mf-anim-particle-orbit', color: '#38bdf8' },
  { id: 'sparkleAuraLoop', cat: 'combo', target: 'all', label: 'Aura Kilau', animClass: 'mf-anim-sparkle-aura', color: '#fde047' },
  { id: 'confettiRainLoop', cat: 'combo', target: 'all', label: 'Hujan Konfeti', animClass: 'mf-anim-confetti-rain', color: '#f472b6' },
  { id: 'turntable3DLoop', cat: 'combo', target: 'all', label: 'Putar 3D Y', animClass: 'mf-anim-turntable-3d', color: '#818cf8' },
  { id: 'gyroCube3DLoop', cat: 'combo', target: 'all', label: 'Giroskop 3D', animClass: 'mf-anim-gyro-3d', color: '#22d3ee' },
  { id: 'levitateOrbit3DLoop', cat: 'combo', target: 'all', label: 'Melayang 3D Pro', animClass: 'mf-anim-levitate-3d', color: '#a3ff12' },
  { id: 'shockwavePulseLoop', cat: 'combo', target: 'all', label: 'Denyut Kejut', animClass: 'mf-anim-shockwave-pulse', color: '#fb7185' },
  { id: 'neonStrobeLoop', cat: 'combo', target: 'all', label: 'Strobo Neon', animClass: 'mf-anim-neon-strobe', color: '#00f5d4' },
  { id: 'fireflySwarmLoop', cat: 'combo', target: 'all', label: 'Kunang-Kunang', animClass: 'mf-anim-firefly-swarm', color: '#fbbf24' },
  { id: 'pendulum3DLoop', cat: 'combo', target: 'all', label: 'Ayun 3D', animClass: 'mf-anim-pendulum-3d', color: '#c084fc' }
];

export function getAnimationCatalogForLayerType(layerType, category = null) {
  const isText = layerType === 'text';
  return ANIMATION_CATALOG.filter((item) => {
    if (category && item.cat !== category) return false;
    if (isText) return item.target === 'text' || item.target === 'all';
    return item.target !== 'text';
  });
}

export const FONT_PRESETS = [
  { id: 'bebas_neue', family: 'Bebas Neue', label: 'Bebas Neue', category: 'Display', weight: '400', italic: false, sample: 'CINEMA TITLE' },
  { id: 'montserrat', family: 'Montserrat', label: 'Montserrat', category: 'Sans', weight: '700', italic: false, sample: 'Modern Clean' },
  { id: 'playfair_display', family: 'Playfair Display', label: 'Playfair Display', category: 'Serif', weight: '700', italic: false, sample: 'Editorial' },
  { id: 'pacifico', family: 'Pacifico', label: 'Pacifico', category: 'Script', weight: '400', italic: false, sample: 'Beach Vibe' },
  { id: 'lobster', family: 'Lobster', label: 'Lobster', category: 'Script', weight: '400', italic: false, sample: 'Retro Diner' },
  { id: 'oswald', family: 'Oswald', label: 'Oswald', category: 'Display', weight: '700', italic: false, sample: 'HEADLINE' },
  { id: 'raleway', family: 'Raleway', label: 'Raleway', category: 'Sans', weight: '600', italic: false, sample: 'Minimalist' },
  { id: 'poppins', family: 'Poppins', label: 'Poppins', category: 'Sans', weight: '700', italic: false, sample: 'Geometric' },
  { id: 'merriweather', family: 'Merriweather', label: 'Merriweather', category: 'Serif', weight: '700', italic: false, sample: 'Classic Story' },
  { id: 'anton', family: 'Anton', label: 'Anton', category: 'Display', weight: '400', italic: false, sample: 'BOLD IMPACT' },
  { id: 'bangers', family: 'Bangers', label: 'Bangers', category: 'Comic', weight: '400', italic: false, sample: 'BOOM POW!' },
  { id: 'permanent_marker', family: 'Permanent Marker', label: 'Permanent Marker', category: 'Hand', weight: '400', italic: false, sample: 'Street Tag' },
  { id: 'orbitron', family: 'Orbitron', label: 'Orbitron', category: 'Tech', weight: '700', italic: false, sample: 'CYBER 2099' },
  { id: 'press_start_2p', family: 'Press Start 2P', label: 'Press Start 2P', category: 'Pixel', weight: '400', italic: false, sample: '8-BIT' },
  { id: 'jetbrains_mono', family: 'JetBrains Mono', label: 'JetBrains Mono', category: 'Mono', weight: '700', italic: false, sample: 'CODE_LOG' },
  { id: 'dancing_script', family: 'Dancing Script', label: 'Dancing Script', category: 'Script', weight: '700', italic: false, sample: 'Wedding Note' },
  { id: 'righteous', family: 'Righteous', label: 'Righteous', category: 'Display', weight: '400', italic: false, sample: 'GROOVY' },
  { id: 'cinzel', family: 'Cinzel', label: 'Cinzel', category: 'Serif', weight: '700', italic: false, sample: 'EMPIRE' },
  { id: 'abril_fatface', family: 'Abril Fatface', label: 'Abril Fatface', category: 'Serif', weight: '400', italic: false, sample: 'Vogue Poster' },
  { id: 'caveat', family: 'Caveat', label: 'Caveat', category: 'Hand', weight: '700', italic: false, sample: 'Quick Sketch' },
  { id: 'fredoka', family: 'Fredoka', label: 'Fredoka', category: 'Rounded', weight: '700', italic: false, sample: 'Bubble Pop' },
  { id: 'rubik', family: 'Rubik', label: 'Rubik', category: 'Sans', weight: '700', italic: false, sample: 'Creator Pro' },
  { id: 'space_grotesk', family: 'Space Grotesk', label: 'Space Grotesk', category: 'Sans', weight: '700', italic: false, sample: 'Tech Studio' },
  { id: 'syne', family: 'Syne', label: 'Syne', category: 'Display', weight: '800', italic: false, sample: 'AVANT GARDE' },
  { id: 'archivo_black', family: 'Archivo Black', label: 'Archivo Black', category: 'Display', weight: '400', italic: false, sample: 'HEAVY BLOCK' },
  { id: 'cormorant_garamond', family: 'Cormorant Garamond', label: 'Cormorant', category: 'Serif', weight: '700', italic: true, sample: 'Luxury Serif' },
  { id: 'satisfy', family: 'Satisfy', label: 'Satisfy', category: 'Script', weight: '400', italic: false, sample: 'Signature' },
  { id: 'great_vibes', family: 'Great Vibes', label: 'Great Vibes', category: 'Script', weight: '400', italic: false, sample: 'Calligraphy' },
  { id: 'indie_flower', family: 'Indie Flower', label: 'Indie Flower', category: 'Hand', weight: '400', italic: false, sample: 'Daily Diary' },
  { id: 'shadows_into_light', family: 'Shadows Into Light', label: 'Shadows Light', category: 'Hand', weight: '400', italic: false, sample: 'Soft Note' },
  { id: 'amatic_sc', family: 'Amatic SC', label: 'Amatic SC', category: 'Hand', weight: '700', italic: false, sample: 'HAND LETTER' },
  { id: 'russo_one', family: 'Russo One', label: 'Russo One', category: 'Tech', weight: '400', italic: false, sample: 'ESPORTS PRO' },
  { id: 'black_ops_one', family: 'Black Ops One', label: 'Black Ops One', category: 'Display', weight: '400', italic: false, sample: 'TACTICAL' },
  { id: 'monoton', family: 'Monoton', label: 'Monoton', category: 'Retro', weight: '400', italic: false, sample: 'DISCO' },
  { id: 'bungee', family: 'Bungee', label: 'Bungee', category: 'Display', weight: '400', italic: false, sample: 'URBAN SIGN' },
  { id: 'creepster', family: 'Creepster', label: 'Creepster', category: 'Retro', weight: '400', italic: false, sample: 'SPOOKY' },
  { id: 'audiowide', family: 'Audiowide', label: 'Audiowide', category: 'Tech', weight: '400', italic: false, sample: 'SYNTHWAVE' },
  { id: 'silkscreen', family: 'Silkscreen', label: 'Silkscreen', category: 'Pixel', weight: '400', italic: false, sample: 'ARCADE HUD' },
  { id: 'chakra_petch', family: 'Chakra Petch', label: 'Chakra Petch', category: 'Tech', weight: '700', italic: false, sample: 'MECHA UI' },
  { id: 'kanit', family: 'Kanit', label: 'Kanit', category: 'Sans', weight: '700', italic: true, sample: 'SPEED REEL' },
  { id: 'dm_serif_display', family: 'DM Serif Display', label: 'DM Serif', category: 'Serif', weight: '400', italic: false, sample: 'Magazine' },
  { id: 'barlow_condensed', family: 'Barlow Condensed', label: 'Barlow Cond', category: 'Display', weight: '700', italic: false, sample: 'SUBTITLE PRO' },
  { id: 'comfortaa', family: 'Comfortaa', label: 'Comfortaa', category: 'Rounded', weight: '700', italic: false, sample: 'Soft Round' },
  { id: 'sacramento', family: 'Sacramento', label: 'Sacramento', category: 'Script', weight: '400', italic: false, sample: 'Fine Script' },
  { id: 'special_elite', family: 'Special Elite', label: 'Special Elite', category: 'Mono', weight: '400', italic: false, sample: 'TYPEWRITER' },
  { id: 'titan_one', family: 'Titan One', label: 'Titan One', category: 'Comic', weight: '400', italic: false, sample: 'CHUNK POP' },
  { id: 'patua_one', family: 'Patua One', label: 'Patua One', category: 'Serif', weight: '400', italic: false, sample: 'Headline Slab' },
  { id: 'fugaz_one', family: 'Fugaz One', label: 'Fugaz One', category: 'Display', weight: '400', italic: false, sample: 'TURBO SPORT' },
  { id: 'kaushan_script', family: 'Kaushan Script', label: 'Kaushan Script', category: 'Script', weight: '400', italic: false, sample: 'Brush Ink' },
  { id: 'plus_jakarta_sans', family: 'Plus Jakarta Sans', label: 'Plus Jakarta', category: 'Sans', weight: '800', italic: false, sample: 'Clean UI' },
  { id: 'inter', family: 'Inter', label: 'Inter', category: 'Sans', weight: '700', italic: false, sample: 'Studio Sans' },
  { id: 'roboto', family: 'Roboto', label: 'Roboto', category: 'Sans', weight: '700', italic: false, sample: 'Android Pro' },
  { id: 'roboto_mono', family: 'Roboto Mono', label: 'Roboto Mono', category: 'Mono', weight: '700', italic: false, sample: '00:14:22' },
  { id: 'outfit', family: 'Outfit', label: 'Outfit', category: 'Sans', weight: '700', italic: false, sample: 'Modern Brand' },
  { id: 'dm_sans', family: 'DM Sans', label: 'DM Sans', category: 'Sans', weight: '700', italic: false, sample: 'Crisp Caption' },
  { id: 'sora', family: 'Sora', label: 'Sora', category: 'Tech', weight: '700', italic: false, sample: 'FUTURE UI' },
  { id: 'fira_code', family: 'Fira Code', label: 'Fira Code', category: 'Mono', weight: '700', italic: false, sample: 'const fx =>' },
  { id: 'lato', family: 'Lato', label: 'Lato', category: 'Sans', weight: '700', italic: false, sample: 'Balanced' },
  { id: 'nunito', family: 'Nunito', label: 'Nunito', category: 'Rounded', weight: '800', italic: false, sample: 'Friendly Soft' },
  { id: 'quicksand', family: 'Quicksand', label: 'Quicksand', category: 'Rounded', weight: '700', italic: false, sample: 'Airy Pastel' },
  { id: 'josefin_sans', family: 'Josefin Sans', label: 'Josefin Sans', category: 'Sans', weight: '700', italic: false, sample: 'ART DECO' },
  { id: 'archivo', family: 'Archivo', label: 'Archivo', category: 'Sans', weight: '800', italic: false, sample: 'POSTER BOLD' },
  { id: 'lilita_one', family: 'Lilita One', label: 'Lilita One', category: 'Comic', weight: '400', italic: false, sample: 'FUN STICKER' },
  { id: 'concert_one', family: 'Concert One', label: 'Concert One', category: 'Display', weight: '400', italic: false, sample: 'LIVE STAGE' },
  { id: 'luckiest_guy', family: 'Luckiest Guy', label: 'Luckiest Guy', category: 'Comic', weight: '400', italic: false, sample: 'CARTOON HIT' },
  { id: 'passion_one', family: 'Passion One', label: 'Passion One', category: 'Display', weight: '700', italic: false, sample: 'BIG HEADLINE' },
  { id: 'ultra', family: 'Ultra', label: 'Ultra', category: 'Serif', weight: '400', italic: false, sample: 'HEAVY SLAB' },
  { id: 'courgette', family: 'Courgette', label: 'Courgette', category: 'Script', weight: '400', italic: false, sample: 'Story Quote' },
  { id: 'yellowtail', family: 'Yellowtail', label: 'Yellowtail', category: 'Script', weight: '400', italic: false, sample: 'Retro Brush' },
  { id: 'marcellus', family: 'Marcellus', label: 'Marcellus', category: 'Serif', weight: '400', italic: false, sample: 'CLASSIC FILM' }
];


export const TEXT_TEMPLATE_CATEGORIES = [
  { id: 'all', label: 'All' },
  { id: 'favorites', label: 'Favorit' },
  { id: 'withShapes', label: '+ Shape' },
  { id: 'titles', label: 'Titles' },
  { id: 'captions', label: 'Captions' },
  { id: 'broadcast', label: 'Broadcast' },
  { id: 'social', label: 'Social & CTA' },
  { id: 'commerce', label: 'Cards & Promo' },
  { id: 'stylized', label: 'Stylized' },
  { id: 'editorial', label: 'Editorial' }
];

export const LEGACY_TEXT_TEMPLATE_ALIASES = {
  minimalSub: 'minimalCaption',
  neonTitle: 'neonSign',
  breakingNews: 'newsBulletin',
  vlogTag: 'vlogDiary',
  cinemaSerif: 'cinematicSerif',
  retroGold: 'luxuryGold',
  quoteBubble: 'speechBubble',
  boldPop: 'gamingStream',
  sunsetGrad: 'travelPostcard',
  arcBadge: 'kidsPlayful'
};

const TPL_CAT_LABELS = {
  titles: 'Titles',
  captions: 'Captions',
  broadcast: 'Broadcast',
  social: 'Social & CTA',
  commerce: 'Cards & Promo',
  stylized: 'Stylized',
  editorial: 'Editorial'
};

function makeShapeSpec(spec) {
  const inAnim = spec.animations?.in || (spec.presetIn ? { presetId: spec.presetIn, durFrames: spec.inFrames || 16 } : { presetId: 'fadeIn', durFrames: 16 });
  const outAnim = spec.animations?.out || (spec.presetOut ? { presetId: spec.presetOut, durFrames: spec.outFrames || 14 } : { presetId: 'fadeOut', durFrames: 14 });
  return {
    id: spec.id || 'shape_bg',
    label: spec.label || 'Template Shape',
    shapeType: spec.shapeType || 'rectangle',
    dx: Number(spec.dx) || 0,
    dy: Number(spec.dy) || 0,
    dxRatio: Number(spec.dxRatio) || 0,
    dyRatio: Number(spec.dyRatio) || 0,
    width: Number(spec.width) || 320,
    height: Number(spec.height) || 84,
    widthRatio: spec.widthRatio ?? null,
    fillColor: spec.fillColor || '#0F172A',
    strokeColor: spec.strokeColor || '#A3FF12',
    strokeWidth: Number(spec.strokeWidth) || 0,
    cornerRadius: Number(spec.cornerRadius) || 0,
    opacity: spec.opacity ?? 1,
    rotation: Number(spec.rotation) || 0,
    zOffset: spec.zOffset ?? -1,
    animations: {
      in: inAnim,
      out: outAnim,
      combo: spec.animations?.combo || null
    }
  };
}

function makeTextTemplate(spec) {
  const tp = spec.textProps || {};
  const animIn = spec.animations?.in !== undefined
    ? spec.animations.in
    : (spec.presetIn ? { presetId: spec.presetIn, durFrames: spec.inFrames || 18 } : null);
  const animOut = spec.animations?.out !== undefined
    ? spec.animations.out
    : (spec.presetOut ? { presetId: spec.presetOut, durFrames: spec.outFrames || 16 } : null);
  const animCombo = spec.animations?.combo !== undefined
    ? spec.animations.combo
    : (spec.presetCombo ? { presetId: spec.presetCombo, durFrames: spec.comboFrames || 24 } : null);
  const shapes = Array.isArray(spec.shapes) ? spec.shapes.map(makeShapeSpec) : [];
  const rawMargin = tp.margin || {};
  return {
    id: spec.id,
    label: spec.label,
    cat: spec.cat || 'titles',
    categoryLabel: spec.categoryLabel || TPL_CAT_LABELS[spec.cat] || 'Titles',
    description: spec.description || '',
    sample: spec.sample || spec.label.toUpperCase(),
    isPro: false,
    hasShapes: shapes.length > 0,
    durationSec: spec.durationSec || 4,
    textAnimUnit: spec.textAnimUnit || 'sentence',
    defaultTransform: {
      xRatio: spec.defaultTransform?.xRatio ?? 0,
      yRatio: spec.defaultTransform?.yRatio ?? 0,
      scaleX: spec.defaultTransform?.scaleX ?? 1,
      scaleY: spec.defaultTransform?.scaleY ?? 1,
      rotation: spec.defaultTransform?.rotation ?? 0
    },
    textProps: {
      text: tp.text || spec.label,
      fontFamily: tp.fontFamily || 'Plus Jakarta Sans',
      fontFallback: tp.fontFallback || 'system-ui, -apple-system, sans-serif',
      fontSize: tp.fontSize ?? 64,
      fontWeight: tp.fontWeight || '700',
      italic: Boolean(tp.italic),
      underline: Boolean(tp.underline),
      textCase: tp.textCase || 'normal',
      color: tp.color || '#FFFFFF',
      gradientEnabled: Boolean(tp.gradientEnabled),
      gradientColor2: tp.gradientColor2 || '#A3FF12',
      strokeColor: tp.strokeColor || '#000000',
      strokeWidth: tp.strokeWidth ?? 0,
      shadowColor: tp.shadowColor || 'rgba(0,0,0,0.65)',
      shadowBlur: tp.shadowBlur ?? 0,
      shadowOffsetX: tp.shadowOffsetX ?? 0,
      shadowOffsetY: tp.shadowOffsetY ?? 0,
      bgEnabled: Boolean(tp.bgEnabled),
      bgColor: tp.bgColor || '#0B0E14',
      bgOpacity: tp.bgOpacity ?? 0.85,
      bgRadius: tp.bgRadius ?? 12,
      bgPadding: tp.bgPadding ?? 16,
      bgStrokeColor: tp.bgStrokeColor || '#A3FF12',
      bgStrokeWidth: tp.bgStrokeWidth ?? 0,
      align: tp.align || 'center',
      margin: {
        top: rawMargin.top ?? 8,
        right: rawMargin.right ?? 18,
        bottom: rawMargin.bottom ?? 8,
        left: rawMargin.left ?? 18
      },
      lineHeight: tp.lineHeight ?? 1.2,
      letterSpacing: tp.letterSpacing ?? 0,
      curve: tp.curve ?? 0,
      highlightColor: tp.highlightColor || null
    },
    animations: {
      in: animIn,
      out: animOut,
      combo: animCombo
    },
    presetIn: animIn?.presetId || null,
    presetOut: animOut?.presetId || null,
    presetCombo: animCombo?.presetId || null,
    shapes
  };
}

export const TEXT_TEMPLATES = [
  makeTextTemplate({
    id: 'cleanTitle',
    label: 'Clean Title',
    cat: 'titles',
    description: 'Judul bersih minimalis; sans-serif tebal, rata tengah, tracking sedikit renggang.',
    sample: 'CLEAN',
    isPro: false,
    textProps: {
      text: 'CLEAN STORY TITLE',
      fontFamily: 'Plus Jakarta Sans',
      fontFallback: 'Inter, system-ui, sans-serif',
      fontSize: 66,
      fontWeight: '800',
      textCase: 'upper',
      color: '#FFFFFF',
      strokeWidth: 0,
      shadowColor: 'rgba(0,0,0,0.45)',
      shadowBlur: 12,
      shadowOffsetY: 3,
      align: 'center',
      margin: { top: 12, right: 24, bottom: 12, left: 24 },
      lineHeight: 1.15,
      letterSpacing: 4
    },
    presetIn: 'textSlideUpFade',
    presetOut: 'textFadeDown'
  }),
  makeTextTemplate({
    id: 'boldHeadline',
    label: 'Bold Headline',
    cat: 'titles',
    description: 'Headline tebal untuk pembuka video; kontras tinggi dan hierarki dua baris.',
    sample: 'BOLD\nOPEN',
    isPro: false,
    textProps: {
      text: 'HIGH IMPACT\nVIDEO OPENER',
      fontFamily: 'Montserrat',
      fontFallback: 'Arial Black, sans-serif',
      fontSize: 72,
      fontWeight: '900',
      textCase: 'upper',
      color: '#FFFFFF',
      gradientEnabled: true,
      gradientColor2: '#A3FF12',
      strokeColor: '#090D16',
      strokeWidth: 5,
      shadowColor: 'rgba(0,0,0,0.85)',
      shadowBlur: 16,
      shadowOffsetY: 6,
      align: 'center',
      margin: { top: 10, right: 20, bottom: 10, left: 20 },
      lineHeight: 1.06,
      letterSpacing: 2
    },
    presetIn: 'textZoomFocus',
    presetOut: 'textZoomFadeOut'
  }),
  makeTextTemplate({
    id: 'minimalCaption',
    label: 'Minimal Caption',
    cat: 'captions',
    description: 'Caption kecil sederhana di area bawah; mudah dibaca dan tidak menutupi subjek.',
    sample: 'Minimal cap',
    isPro: false,
    defaultTransform: { yRatio: 0.34 },
    textProps: {
      text: 'Ringkas dan jelas di bagian bawah layar',
      fontFamily: 'Plus Jakarta Sans',
      fontFallback: 'system-ui, sans-serif',
      fontSize: 38,
      fontWeight: '600',
      color: '#F8FAFC',
      strokeColor: '#05070B',
      strokeWidth: 3,
      shadowColor: 'rgba(0,0,0,0.85)',
      shadowBlur: 8,
      shadowOffsetY: 2,
      bgEnabled: true,
      bgColor: '#070B12',
      bgOpacity: 0.52,
      bgRadius: 10,
      bgPadding: 12,
      align: 'center',
      margin: { top: 6, right: 20, bottom: 6, left: 20 },
      lineHeight: 1.24,
      letterSpacing: 0
    },
    presetIn: 'fadeIn',
    presetOut: 'fadeOut'
  }),
  makeTextTemplate({
    id: 'lowerThird',
    label: 'Lower Third',
    cat: 'broadcast',
    description: 'Nama atau jabatan di sepertiga bawah; garis aksen tipis dan animasi opsional.',
    sample: 'ALEX · PRO',
    isPro: true,
    defaultTransform: { xRatio: -0.14, yRatio: 0.30 },
    textProps: {
      text: 'NADIA KUSUMA\nCreative Director',
      fontFamily: 'Montserrat',
      fontFallback: 'Segoe UI, sans-serif',
      fontSize: 42,
      fontWeight: '700',
      color: '#FFFFFF',
      strokeWidth: 0,
      shadowColor: 'rgba(0,0,0,0.65)',
      shadowBlur: 10,
      shadowOffsetY: 2,
      align: 'left',
      margin: { top: 10, right: 24, bottom: 10, left: 22 },
      lineHeight: 1.26,
      letterSpacing: 1
    },
    presetIn: 'textSlideLeftIn',
    presetOut: 'textSlideLeftOut',
    shapes: [
      {
        id: 'lt_panel',
        label: 'Lower Third Panel',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        width: 470,
        height: 118,
        fillColor: '#0F172A',
        strokeColor: '#A3FF12',
        strokeWidth: 1,
        cornerRadius: 12,
        opacity: 0.9,
        zOffset: -2,
        presetIn: 'slideInLeft',
        presetOut: 'slideOutLeft',
        inFrames: 16,
        outFrames: 14
      },
      {
        id: 'lt_accent',
        label: 'Lower Third Accent Line',
        shapeType: 'rectangle',
        dx: -228,
        dy: 0,
        width: 8,
        height: 92,
        fillColor: '#A3FF12',
        cornerRadius: 4,
        opacity: 1,
        zOffset: -1,
        presetIn: 'slideInUp',
        presetOut: 'slideOutDown',
        inFrames: 20,
        outFrames: 14
      }
    ]
  }),
  makeTextTemplate({
    id: 'nameTag',
    label: 'Name Tag',
    cat: 'social',
    description: 'Label nama singkat dengan bidang warna solid dan sudut membulat.',
    sample: 'NAME TAG',
    isPro: false,
    defaultTransform: { xRatio: -0.18, yRatio: 0.28 },
    textProps: {
      text: 'RAMA PRATAMA',
      fontFamily: 'Rubik',
      fontFallback: 'system-ui, sans-serif',
      fontSize: 44,
      fontWeight: '800',
      color: '#081018',
      strokeWidth: 0,
      shadowBlur: 0,
      align: 'center',
      margin: { top: 8, right: 24, bottom: 8, left: 24 },
      lineHeight: 1.15,
      letterSpacing: 1
    },
    presetIn: 'textPopBounce',
    presetOut: 'textZoomFadeOut',
    shapes: [
      {
        id: 'nametag_pill',
        label: 'Name Tag Pill',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        width: 390,
        height: 82,
        fillColor: '#A3FF12',
        strokeColor: '#FFFFFF',
        strokeWidth: 3,
        cornerRadius: 40,
        opacity: 1,
        zOffset: -1,
        presetIn: 'bounceIn',
        presetOut: 'shrinkBounceOut',
        inFrames: 16,
        outFrames: 14
      }
    ]
  }),
  makeTextTemplate({
    id: 'subtitleBar',
    label: 'Subtitle Bar',
    cat: 'captions',
    description: 'Subtitle dengan latar semi-transparan; mendukung dua baris dan safe area.',
    sample: 'SUB BAR',
    isPro: false,
    defaultTransform: { yRatio: 0.35 },
    textProps: {
      text: 'Baris pertama subtitle yang jelas\nBaris kedua tetap di safe area',
      fontFamily: 'Barlow Condensed',
      fontFallback: 'Roboto, sans-serif',
      fontSize: 40,
      fontWeight: '700',
      color: '#FFFFFF',
      strokeColor: '#000000',
      strokeWidth: 2,
      shadowColor: 'rgba(0,0,0,0.8)',
      shadowBlur: 6,
      shadowOffsetY: 2,
      align: 'center',
      margin: { top: 10, right: 32, bottom: 10, left: 32 },
      lineHeight: 1.25,
      letterSpacing: 0
    },
    presetIn: 'fadeIn',
    presetOut: 'fadeOut',
    shapes: [
      {
        id: 'subbar_bg',
        label: 'Subtitle Bar Strip',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        widthRatio: 0.86,
        width: 920,
        height: 118,
        fillColor: '#070B12',
        strokeColor: '#334155',
        strokeWidth: 1,
        cornerRadius: 14,
        opacity: 0.72,
        zOffset: -1,
        presetIn: 'fadeIn',
        presetOut: 'fadeOut',
        inFrames: 12,
        outFrames: 12
      }
    ]
  }),
  makeTextTemplate({
    id: 'karaokeHighlight',
    label: 'Karaoke Highlight',
    cat: 'captions',
    description: 'Teks lirik dengan kata aktif diberi warna berbeda mengikuti timestamp.',
    sample: 'LYRICS ♪',
    isPro: true,
    textAnimUnit: 'char',
    defaultTransform: { yRatio: 0.28 },
    textProps: {
      text: 'Ikuti irama musik malam ini',
      fontFamily: 'Fredoka',
      fontFallback: 'Poppins, sans-serif',
      fontSize: 54,
      fontWeight: '700',
      color: '#FDE047',
      gradientEnabled: true,
      gradientColor2: '#BEFF52',
      strokeColor: '#0F172A',
      strokeWidth: 6,
      shadowColor: 'rgba(163,255,18,0.6)',
      shadowBlur: 14,
      shadowOffsetY: 3,
      align: 'center',
      margin: { top: 8, right: 18, bottom: 8, left: 18 },
      lineHeight: 1.2,
      letterSpacing: 1,
      highlightColor: '#FDE047'
    },
    presetIn: 'textPopBounce',
    presetOut: 'textFadeDown',
    shapes: [
      {
        id: 'karaoke_bar',
        label: 'Karaoke Stage Pill',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        width: 660,
        height: 92,
        fillColor: '#1E1B4B',
        strokeColor: '#A3FF12',
        strokeWidth: 2,
        cornerRadius: 46,
        opacity: 0.78,
        zOffset: -1,
        presetIn: 'zoomIn',
        presetOut: 'fadeOut',
        inFrames: 14,
        outFrames: 14
      }
    ]
  }),
  makeTextTemplate({
    id: 'typewriterTitle',
    label: 'Typewriter Title',
    cat: 'titles',
    description: 'Judul bergaya mesin tik; karakter tampil bertahap.',
    sample: 'TYPE_',
    isPro: false,
    textAnimUnit: 'char',
    textProps: {
      text: 'DAY 01 // ARCHIVE LOG',
      fontFamily: 'Special Elite',
      fontFallback: 'Courier New, monospace',
      fontSize: 54,
      fontWeight: '400',
      color: '#F8FAFC',
      strokeWidth: 0,
      shadowColor: 'rgba(0,0,0,0.75)',
      shadowBlur: 8,
      shadowOffsetY: 2,
      bgEnabled: true,
      bgColor: '#0B0F17',
      bgOpacity: 0.72,
      bgRadius: 8,
      bgPadding: 18,
      align: 'left',
      margin: { top: 8, right: 20, bottom: 8, left: 20 },
      lineHeight: 1.25,
      letterSpacing: 2
    },
    presetIn: 'textTypeReveal',
    presetOut: 'fadeOut',
    shapes: [
      {
        id: 'type_cursor',
        label: 'Typewriter Cursor Line',
        shapeType: 'line',
        dx: 0,
        dy: 46,
        width: 520,
        height: 4,
        fillColor: '#A3FF12',
        strokeColor: '#A3FF12',
        strokeWidth: 3,
        opacity: 0.85,
        zOffset: -1,
        presetIn: 'slideInLeft',
        presetOut: 'fadeOut',
        inFrames: 18,
        outFrames: 12
      }
    ]
  }),
  makeTextTemplate({
    id: 'cinematicSerif',
    label: 'Cinematic Serif',
    cat: 'editorial',
    description: 'Judul serif elegan dengan tracking lebar dan warna gading.',
    sample: 'CINEMA',
    isPro: false,
    textProps: {
      text: 'A QUIET HORIZON',
      fontFamily: 'Cinzel',
      fontFallback: 'Georgia, Times New Roman, serif',
      fontSize: 64,
      fontWeight: '700',
      textCase: 'upper',
      color: '#F6F0E4',
      strokeWidth: 0,
      shadowColor: 'rgba(0,0,0,0.85)',
      shadowBlur: 18,
      shadowOffsetY: 4,
      align: 'center',
      margin: { top: 14, right: 28, bottom: 14, left: 28 },
      lineHeight: 1.2,
      letterSpacing: 8
    },
    presetIn: 'fadeIn',
    presetOut: 'fadeOut'
  }),
  makeTextTemplate({
    id: 'luxuryGold',
    label: 'Luxury Gold',
    cat: 'editorial',
    description: 'Tipografi premium warna emas dengan highlight lembut; cocok untuk promosi.',
    sample: 'GOLD',
    isPro: true,
    textProps: {
      text: 'SIGNATURE COLLECTION',
      fontFamily: 'Playfair Display',
      fontFallback: 'Georgia, serif',
      fontSize: 60,
      fontWeight: '700',
      textCase: 'upper',
      color: '#FFF6D6',
      gradientEnabled: true,
      gradientColor2: '#D97706',
      strokeColor: '#451A03',
      strokeWidth: 2,
      shadowColor: 'rgba(245,158,11,0.58)',
      shadowBlur: 20,
      shadowOffsetY: 3,
      align: 'center',
      margin: { top: 12, right: 26, bottom: 12, left: 26 },
      lineHeight: 1.18,
      letterSpacing: 4
    },
    presetIn: 'textZoomFocus',
    presetOut: 'fadeOut',
    shapes: [
      {
        id: 'gold_rule',
        label: 'Luxury Gold Hairline',
        shapeType: 'line',
        dx: 0,
        dy: 46,
        width: 340,
        height: 4,
        fillColor: '#FBBF24',
        strokeColor: '#FBBF24',
        strokeWidth: 3,
        opacity: 0.9,
        zOffset: -1,
        presetIn: 'zoomIn',
        presetOut: 'zoomOut',
        inFrames: 18,
        outFrames: 14
      }
    ]
  }),
  makeTextTemplate({
    id: 'neonSign',
    label: 'Neon Sign',
    cat: 'stylized',
    description: 'Teks neon bercahaya dengan outline dan glow yang dapat diatur.',
    sample: 'NEON',
    isPro: true,
    textProps: {
      text: 'MIDNIGHT STUDIO',
      fontFamily: 'Audiowide',
      fontFallback: 'Impact, sans-serif',
      fontSize: 66,
      fontWeight: '400',
      textCase: 'upper',
      color: '#FFFFFF',
      strokeColor: '#A3FF12',
      strokeWidth: 4,
      shadowColor: '#A3FF12',
      shadowBlur: 26,
      shadowOffsetY: 0,
      align: 'center',
      margin: { top: 14, right: 26, bottom: 14, left: 26 },
      lineHeight: 1.16,
      letterSpacing: 3
    },
    presetIn: 'zoomIn',
    presetOut: 'fadeOut',
    shapes: [
      {
        id: 'neon_frame',
        label: 'Neon Glow Frame',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        width: 640,
        height: 118,
        fillColor: '#040814',
        strokeColor: '#EC4899',
        strokeWidth: 4,
        cornerRadius: 16,
        opacity: 0.78,
        zOffset: -1,
        presetIn: 'popUp',
        presetOut: 'zoomOut',
        inFrames: 16,
        outFrames: 14
      }
    ]
  }),
  makeTextTemplate({
    id: 'retroVhs',
    label: 'Retro VHS',
    cat: 'stylized',
    description: 'Judul retro dengan warna pudar, garis scanline dekoratif, dan bayangan.',
    sample: 'VHS 94',
    isPro: true,
    textProps: {
      text: 'PLAY ▶ 1994 TAPE',
      fontFamily: 'JetBrains Mono',
      fontFallback: 'Consolas, monospace',
      fontSize: 54,
      fontWeight: '700',
      italic: true,
      color: '#FDE68A',
      strokeColor: '#BE123C',
      strokeWidth: 3,
      shadowColor: '#76D900',
      shadowBlur: 6,
      shadowOffsetX: 4,
      shadowOffsetY: 3,
      align: 'center',
      margin: { top: 10, right: 20, bottom: 10, left: 20 },
      lineHeight: 1.2,
      letterSpacing: 2
    },
    presetIn: 'slideInLeft',
    presetOut: 'fadeOut',
    shapes: [
      {
        id: 'vhs_scan_top',
        label: 'VHS Scanline Top',
        shapeType: 'line',
        dx: 0,
        dy: -42,
        width: 560,
        height: 4,
        fillColor: '#A3FF12',
        strokeColor: '#A3FF12',
        strokeWidth: 3,
        opacity: 0.75,
        zOffset: -1,
        presetIn: 'slideInLeft',
        presetOut: 'slideOutRight',
        inFrames: 16,
        outFrames: 12
      },
      {
        id: 'vhs_scan_bot',
        label: 'VHS Scanline Bottom',
        shapeType: 'line',
        dx: 0,
        dy: 42,
        width: 560,
        height: 4,
        fillColor: '#F43F5E',
        strokeColor: '#F43F5E',
        strokeWidth: 3,
        opacity: 0.75,
        zOffset: -1,
        presetIn: 'slideInRight',
        presetOut: 'slideOutLeft',
        inFrames: 16,
        outFrames: 12
      }
    ]
  }),
  makeTextTemplate({
    id: 'glitchHeadline',
    label: 'Glitch Headline',
    cat: 'stylized',
    description: 'Judul digital dengan aksen RGB split dan potongan garis.',
    sample: 'GLITCH',
    isPro: true,
    textProps: {
      text: 'SYSTEM OVERRIDE',
      fontFamily: 'Chakra Petch',
      fontFallback: 'Impact, sans-serif',
      fontSize: 66,
      fontWeight: '700',
      italic: true,
      textCase: 'upper',
      color: '#FFFFFF',
      strokeColor: '#FF2E93',
      strokeWidth: 3,
      shadowColor: '#A3FF12',
      shadowBlur: 4,
      shadowOffsetX: -5,
      shadowOffsetY: 2,
      align: 'center',
      margin: { top: 10, right: 20, bottom: 10, left: 20 },
      lineHeight: 1.12,
      letterSpacing: 3
    },
    presetIn: 'textElasticPop',
    presetOut: 'textZoomBurstOut',
    shapes: [
      {
        id: 'glitch_slice_lime',
        label: 'Glitch Lime Cut',
        shapeType: 'rectangle',
        dx: -40,
        dy: -24,
        width: 460,
        height: 10,
        fillColor: '#A3FF12',
        opacity: 0.85,
        zOffset: -1,
        presetIn: 'slideInRight',
        presetOut: 'slideOutLeft',
        inFrames: 12,
        outFrames: 10
      },
      {
        id: 'glitch_slice_pink',
        label: 'Glitch Pink Cut',
        shapeType: 'rectangle',
        dx: 45,
        dy: 26,
        width: 390,
        height: 8,
        fillColor: '#FF2E93',
        opacity: 0.85,
        zOffset: -1,
        presetIn: 'slideInLeft',
        presetOut: 'slideOutRight',
        inFrames: 12,
        outFrames: 10
      }
    ]
  }),
  makeTextTemplate({
    id: 'newsBulletin',
    label: 'News Bulletin',
    cat: 'broadcast',
    description: 'Judul berita dengan bar tegas, label breaking, dan area headline.',
    sample: 'NEWS',
    isPro: true,
    defaultTransform: { yRatio: 0.30 },
    textProps: {
      text: 'LIVE · LAPORAN UTAMA HARI INI',
      fontFamily: 'Oswald',
      fontFallback: 'Roboto Condensed, sans-serif',
      fontSize: 48,
      fontWeight: '700',
      textCase: 'upper',
      color: '#FFFFFF',
      strokeWidth: 0,
      shadowColor: 'rgba(0,0,0,0.65)',
      shadowBlur: 6,
      shadowOffsetY: 2,
      align: 'left',
      margin: { top: 10, right: 24, bottom: 10, left: 24 },
      lineHeight: 1.15,
      letterSpacing: 1
    },
    presetIn: 'slideInLeft',
    presetOut: 'slideOutLeft',
    shapes: [
      {
        id: 'news_bar_dark',
        label: 'News Headline Bar',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        widthRatio: 0.88,
        width: 960,
        height: 84,
        fillColor: '#0F172A',
        strokeColor: '#DC2626',
        strokeWidth: 2,
        cornerRadius: 6,
        opacity: 0.95,
        zOffset: -2,
        presetIn: 'slideInLeft',
        presetOut: 'slideOutLeft',
        inFrames: 14,
        outFrames: 12
      },
      {
        id: 'news_badge_red',
        label: 'Breaking Red Accent',
        shapeType: 'rectangle',
        dx: -360,
        dy: 0,
        width: 140,
        height: 84,
        fillColor: '#DC2626',
        cornerRadius: 6,
        opacity: 1,
        zOffset: -1,
        presetIn: 'popUp',
        presetOut: 'fadeOut',
        inFrames: 16,
        outFrames: 12
      }
    ]
  }),
  makeTextTemplate({
    id: 'documentaryLabel',
    label: 'Documentary Label',
    cat: 'editorial',
    description: 'Label dokumenter yang tenang; nomor bab, lokasi, atau tanggal.',
    sample: 'DOC 01',
    isPro: false,
    defaultTransform: { xRatio: -0.18, yRatio: 0.24 },
    textProps: {
      text: 'BAGIAN 02 · JAKARTA, 1998',
      fontFamily: 'Merriweather',
      fontFallback: 'Georgia, serif',
      fontSize: 38,
      fontWeight: '700',
      color: '#F1F5F9',
      strokeWidth: 0,
      shadowColor: 'rgba(0,0,0,0.7)',
      shadowBlur: 10,
      shadowOffsetY: 2,
      align: 'left',
      margin: { top: 8, right: 20, bottom: 8, left: 22 },
      lineHeight: 1.3,
      letterSpacing: 2
    },
    presetIn: 'fadeIn',
    presetOut: 'fadeOut',
    shapes: [
      {
        id: 'doc_rule',
        label: 'Documentary Left Rule',
        shapeType: 'rectangle',
        dx: -245,
        dy: 0,
        width: 4,
        height: 58,
        fillColor: '#E2E8F0',
        opacity: 0.85,
        zOffset: -1,
        presetIn: 'slideInUp',
        presetOut: 'fadeOut',
        inFrames: 18,
        outFrames: 14
      }
    ]
  }),
  makeTextTemplate({
    id: 'travelPostcard',
    label: 'Travel Postcard',
    cat: 'social',
    description: 'Judul perjalanan dengan font santai dan label lokasi.',
    sample: 'BALI',
    isPro: false,
    textProps: {
      text: 'Postcard from Bali\nUluwatu Cliff · 06:15',
      fontFamily: 'Pacifico',
      fontFallback: 'Brush Script MT, cursive',
      fontSize: 56,
      fontWeight: '400',
      color: '#FFFBEB',
      gradientEnabled: true,
      gradientColor2: '#FDBA74',
      strokeColor: '#431407',
      strokeWidth: 4,
      shadowColor: 'rgba(0,0,0,0.6)',
      shadowBlur: 12,
      shadowOffsetY: 4,
      align: 'center',
      margin: { top: 12, right: 24, bottom: 12, left: 24 },
      lineHeight: 1.28,
      letterSpacing: 1
    },
    presetIn: 'swingIn',
    presetOut: 'fadeOut',
    shapes: [
      {
        id: 'postcard_frame',
        label: 'Postcard Stamp Border',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        width: 560,
        height: 175,
        fillColor: '#1E293B',
        strokeColor: '#FDE68A',
        strokeWidth: 4,
        cornerRadius: 14,
        opacity: 0.55,
        zOffset: -1,
        presetIn: 'zoomIn',
        presetOut: 'zoomOut',
        inFrames: 16,
        outFrames: 14
      }
    ]
  }),
  makeTextTemplate({
    id: 'vlogDiary',
    label: 'Vlog Diary',
    cat: 'social',
    description: 'Catatan vlog dengan tulisan seperti jurnal dan stiker tanggal.',
    sample: 'VLOG',
    isPro: false,
    defaultTransform: { xRatio: -0.14, yRatio: -0.24 },
    textProps: {
      text: 'DAILY VLOG #14\nSenin · Pagi di Kafe',
      fontFamily: 'Caveat',
      fontFallback: 'Comic Sans MS, cursive',
      fontSize: 56,
      fontWeight: '700',
      color: '#111827',
      strokeWidth: 0,
      shadowBlur: 0,
      align: 'center',
      margin: { top: 8, right: 22, bottom: 8, left: 22 },
      lineHeight: 1.15,
      letterSpacing: 0
    },
    presetIn: 'bounceIn',
    presetOut: 'shrinkBounceOut',
    shapes: [
      {
        id: 'vlog_sticker',
        label: 'Vlog Diary Tag',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        width: 440,
        height: 145,
        fillColor: '#FFD740',
        strokeColor: '#FFFFFF',
        strokeWidth: 4,
        cornerRadius: 22,
        opacity: 1,
        rotation: -2,
        zOffset: -1,
        presetIn: 'bounceIn',
        presetOut: 'shrinkBounceOut',
        inFrames: 16,
        outFrames: 14
      }
    ]
  }),
  makeTextTemplate({
    id: 'foodReview',
    label: 'Food Review',
    cat: 'commerce',
    description: 'Nama makanan dengan aksen label harga/rating; warna hangat.',
    sample: '4.9 ★',
    isPro: false,
    defaultTransform: { yRatio: 0.24 },
    textProps: {
      text: 'RAMEN SPESIAL · ★ 4.9\nRp 48.000',
      fontFamily: 'Patua One',
      fontFallback: 'Georgia, serif',
      fontSize: 48,
      fontWeight: '400',
      color: '#FFF7ED',
      strokeColor: '#7C2D12',
      strokeWidth: 3,
      shadowColor: 'rgba(0,0,0,0.65)',
      shadowBlur: 8,
      shadowOffsetY: 3,
      align: 'center',
      margin: { top: 10, right: 22, bottom: 10, left: 22 },
      lineHeight: 1.24,
      letterSpacing: 0
    },
    presetIn: 'popUp',
    presetOut: 'fadeOut',
    shapes: [
      {
        id: 'food_badge',
        label: 'Warm Food Pill',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        width: 490,
        height: 145,
        fillColor: '#EA580C',
        strokeColor: '#FDBA74',
        strokeWidth: 3,
        cornerRadius: 24,
        opacity: 0.94,
        zOffset: -1,
        presetIn: 'popUp',
        presetOut: 'shrinkBounceOut',
        inFrames: 16,
        outFrames: 14
      }
    ]
  }),
  makeTextTemplate({
    id: 'productSpotlight',
    label: 'Product Spotlight',
    cat: 'commerce',
    description: 'Nama produk dan subjudul fitur; ruang kosong untuk objek produk.',
    sample: 'NEW PRO',
    isPro: true,
    defaultTransform: { xRatio: 0.22, yRatio: -0.10 },
    textProps: {
      text: 'AERO BUDS X2\nActive Noise Canceling',
      fontFamily: 'Space Grotesk',
      fontFallback: 'system-ui, sans-serif',
      fontSize: 46,
      fontWeight: '700',
      color: '#FFFFFF',
      strokeWidth: 0,
      shadowColor: 'rgba(0,0,0,0.55)',
      shadowBlur: 12,
      shadowOffsetY: 3,
      align: 'left',
      margin: { top: 8, right: 16, bottom: 8, left: 16 },
      lineHeight: 1.25,
      letterSpacing: 1
    },
    presetIn: 'textSlideRightIn',
    presetOut: 'textSlideRightOut',
    shapes: [
      {
        id: 'prod_underline',
        label: 'Spotlight Rule',
        shapeType: 'line',
        dx: 0,
        dy: 58,
        width: 360,
        height: 4,
        fillColor: '#A3FF12',
        strokeColor: '#A3FF12',
        strokeWidth: 4,
        opacity: 1,
        zOffset: -1,
        presetIn: 'slideInRight',
        presetOut: 'slideOutRight',
        inFrames: 18,
        outFrames: 14
      }
    ]
  }),
  makeTextTemplate({
    id: 'saleBanner',
    label: 'Sale Banner',
    cat: 'commerce',
    description: 'Headline promo, harga, dan CTA; hierarki informasi jelas.',
    sample: '50% OFF',
    isPro: true,
    textProps: {
      text: 'FLASH SALE 50% OFF\nMulai Rp 99K · Klik Sekarang',
      fontFamily: 'Anton',
      fontFallback: 'Impact, sans-serif',
      fontSize: 56,
      fontWeight: '400',
      textCase: 'upper',
      color: '#FEF08A',
      strokeColor: '#7F1D1D',
      strokeWidth: 4,
      shadowColor: 'rgba(0,0,0,0.65)',
      shadowBlur: 10,
      shadowOffsetY: 3,
      align: 'center',
      margin: { top: 12, right: 26, bottom: 12, left: 26 },
      lineHeight: 1.18,
      letterSpacing: 2
    },
    presetIn: 'rubberIn',
    presetOut: 'shrinkBounceOut',
    shapes: [
      {
        id: 'sale_bg',
        label: 'Sale Banner Card',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        width: 610,
        height: 168,
        fillColor: '#DC2626',
        strokeColor: '#FEF08A',
        strokeWidth: 4,
        cornerRadius: 18,
        opacity: 0.96,
        zOffset: -1,
        presetIn: 'zoomCrashIn',
        presetOut: 'zoomCrashOut',
        inFrames: 16,
        outFrames: 14
      }
    ]
  }),
  makeTextTemplate({
    id: 'realEstateListing',
    label: 'Real Estate Listing',
    cat: 'commerce',
    description: 'Nama properti, lokasi, dan harga; gaya bersih profesional.',
    sample: 'VILLA',
    isPro: true,
    defaultTransform: { xRatio: -0.16, yRatio: 0.22 },
    textProps: {
      text: 'THE EMERALD RESIDENCE\nKemang · Rp 4,2 Miliar',
      fontFamily: 'Raleway',
      fontFallback: 'Helvetica Neue, sans-serif',
      fontSize: 40,
      fontWeight: '600',
      color: '#F8FAFC',
      strokeWidth: 0,
      shadowColor: 'rgba(0,0,0,0.5)',
      shadowBlur: 8,
      shadowOffsetY: 2,
      align: 'left',
      margin: { top: 12, right: 24, bottom: 12, left: 24 },
      lineHeight: 1.32,
      letterSpacing: 1
    },
    presetIn: 'slideInUp',
    presetOut: 'slideOutDown',
    shapes: [
      {
        id: 'estate_card',
        label: 'Listing Info Card',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        width: 520,
        height: 132,
        fillColor: '#0F172A',
        strokeColor: '#D4AF37',
        strokeWidth: 2,
        cornerRadius: 10,
        opacity: 0.92,
        zOffset: -2,
        presetIn: 'slideInUp',
        presetOut: 'slideOutDown',
        inFrames: 16,
        outFrames: 14
      },
      {
        id: 'estate_gold_bar',
        label: 'Listing Gold Trim',
        shapeType: 'rectangle',
        dx: 0,
        dy: 62,
        width: 520,
        height: 6,
        fillColor: '#D4AF37',
        opacity: 1,
        zOffset: -1,
        presetIn: 'slideInLeft',
        presetOut: 'slideOutLeft',
        inFrames: 18,
        outFrames: 12
      }
    ]
  }),
  makeTextTemplate({
    id: 'podcastGuest',
    label: 'Podcast Guest',
    cat: 'broadcast',
    description: 'Nama narasumber dan profesi; lower-third modern.',
    sample: 'GUEST',
    isPro: true,
    defaultTransform: { xRatio: -0.14, yRatio: 0.28 },
    textProps: {
      text: 'DR. DIMAS WIJAYA\nAI & Robotics Researcher',
      fontFamily: 'Plus Jakarta Sans',
      fontFallback: 'system-ui, sans-serif',
      fontSize: 40,
      fontWeight: '800',
      color: '#FFFFFF',
      strokeWidth: 0,
      shadowBlur: 6,
      align: 'left',
      margin: { top: 10, right: 24, bottom: 10, left: 32 },
      lineHeight: 1.25,
      letterSpacing: 0
    },
    presetIn: 'textSlideLeftIn',
    presetOut: 'textSlideLeftOut',
    shapes: [
      {
        id: 'pod_card',
        label: 'Podcast Guest Panel',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        width: 500,
        height: 118,
        fillColor: '#1E1B4B',
        strokeColor: '#A78BFA',
        strokeWidth: 2,
        cornerRadius: 20,
        opacity: 0.94,
        zOffset: -2,
        presetIn: 'slideInLeft',
        presetOut: 'slideOutLeft',
        inFrames: 16,
        outFrames: 14
      },
      {
        id: 'pod_dot',
        label: 'Podcast Mic Dot',
        shapeType: 'circle',
        dx: -222,
        dy: 0,
        width: 24,
        height: 24,
        fillColor: '#F472B6',
        strokeColor: '#FFFFFF',
        strokeWidth: 2,
        opacity: 1,
        zOffset: -1,
        presetIn: 'popUp',
        presetOut: 'zoomOut',
        inFrames: 18,
        outFrames: 12
      }
    ]
  }),
  makeTextTemplate({
    id: 'gamingStream',
    label: 'Gaming Stream',
    cat: 'stylized',
    description: 'Judul gaming dengan outline kuat, aksen neon, dan ruang nama pemain.',
    sample: 'GG WP!',
    isPro: true,
    textProps: {
      text: 'SHADOW_ACE // MVP CLUTCH',
      fontFamily: 'Russo One',
      fontFallback: 'Impact, sans-serif',
      fontSize: 58,
      fontWeight: '400',
      italic: true,
      textCase: 'upper',
      color: '#FFFFFF',
      gradientEnabled: true,
      gradientColor2: '#A3FF12',
      strokeColor: '#090D16',
      strokeWidth: 8,
      shadowColor: '#7C3AED',
      shadowBlur: 18,
      shadowOffsetY: 4,
      align: 'center',
      margin: { top: 10, right: 26, bottom: 10, left: 26 },
      lineHeight: 1.15,
      letterSpacing: 2
    },
    presetIn: 'textElasticPop',
    presetOut: 'textZoomBurstOut',
    shapes: [
      {
        id: 'gaming_hud_box',
        label: 'Gaming HUD Frame',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        width: 680,
        height: 112,
        fillColor: '#090D16',
        strokeColor: '#A3FF12',
        strokeWidth: 4,
        cornerRadius: 12,
        opacity: 0.85,
        zOffset: -1,
        presetIn: 'diagSlideIn',
        presetOut: 'zoomCrashOut',
        inFrames: 14,
        outFrames: 12
      }
    ]
  }),
  makeTextTemplate({
    id: 'sportsScore',
    label: 'Sports Score',
    cat: 'broadcast',
    description: 'Skor pertandingan dua tim dengan label waktu dan nama tim.',
    sample: '2 : 1',
    isPro: true,
    defaultTransform: { yRatio: -0.34 },
    textProps: {
      text: 'GARUDA  2  :  1  EAGLES   ·   78:40',
      fontFamily: 'Fugaz One',
      fontFallback: 'Impact, sans-serif',
      fontSize: 44,
      fontWeight: '400',
      textCase: 'upper',
      color: '#FFFFFF',
      strokeColor: '#0F172A',
      strokeWidth: 3,
      shadowBlur: 6,
      align: 'center',
      margin: { top: 8, right: 24, bottom: 8, left: 24 },
      lineHeight: 1.15,
      letterSpacing: 2
    },
    presetIn: 'slideInDown',
    presetOut: 'slideOutUp',
    shapes: [
      {
        id: 'score_bar',
        label: 'Scoreboard Strip',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        width: 720,
        height: 76,
        fillColor: '#0F172A',
        strokeColor: '#A3FF12',
        strokeWidth: 3,
        cornerRadius: 12,
        opacity: 0.94,
        zOffset: -2,
        presetIn: 'slideInDown',
        presetOut: 'slideOutUp',
        inFrames: 14,
        outFrames: 12
      },
      {
        id: 'score_center_pill',
        label: 'Score Center Pill',
        shapeType: 'rectangle',
        dx: -42,
        dy: 0,
        width: 148,
        height: 76,
        fillColor: '#16A34A',
        cornerRadius: 8,
        opacity: 0.95,
        zOffset: -1,
        presetIn: 'zoomIn',
        presetOut: 'zoomOut',
        inFrames: 16,
        outFrames: 12
      }
    ]
  }),
  makeTextTemplate({
    id: 'quoteCard',
    label: 'Quote Card',
    cat: 'editorial',
    description: 'Kutipan besar dengan tanda kutip dekoratif dan nama pembicara.',
    sample: '“QUOTE”',
    isPro: true,
    textProps: {
      text: '“Detail kecil membedakan karya biasa dengan karya luar biasa.”\n— Studio Note',
      fontFamily: 'DM Serif Display',
      fontFallback: 'Georgia, serif',
      fontSize: 48,
      fontWeight: '400',
      color: '#F8FAFC',
      strokeWidth: 0,
      shadowColor: 'rgba(0,0,0,0.6)',
      shadowBlur: 10,
      shadowOffsetY: 3,
      align: 'center',
      margin: { top: 18, right: 32, bottom: 18, left: 32 },
      lineHeight: 1.32,
      letterSpacing: 0
    },
    presetIn: 'fadeIn',
    presetOut: 'fadeOut',
    shapes: [
      {
        id: 'quote_bg',
        label: 'Quote Card Panel',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        width: 720,
        height: 220,
        fillColor: '#0F172A',
        strokeColor: '#A3FF12',
        strokeWidth: 2,
        cornerRadius: 24,
        opacity: 0.88,
        zOffset: -2,
        presetIn: 'zoomIn',
        presetOut: 'fadeOut',
        inFrames: 16,
        outFrames: 14
      },
      {
        id: 'quote_accent_top',
        label: 'Quote Accent Rule',
        shapeType: 'line',
        dx: 0,
        dy: -84,
        width: 120,
        height: 6,
        fillColor: '#A3FF12',
        strokeColor: '#A3FF12',
        strokeWidth: 5,
        opacity: 1,
        zOffset: -1,
        presetIn: 'slideInLeft',
        presetOut: 'slideOutRight',
        inFrames: 18,
        outFrames: 12
      }
    ]
  }),
  makeTextTemplate({
    id: 'motivational',
    label: 'Motivational',
    cat: 'titles',
    description: 'Pesan motivasi dua atau tiga baris; font tegas dan penekanan kata.',
    sample: 'KEEP\nGOING',
    isPro: false,
    textProps: {
      text: 'MULAI DARI LANGKAH KECIL\nKONSISTEN SETIAP HARI',
      fontFamily: 'Bebas Neue',
      fontFallback: 'Impact, sans-serif',
      fontSize: 70,
      fontWeight: '400',
      textCase: 'upper',
      color: '#FFFFFF',
      gradientEnabled: true,
      gradientColor2: '#FACC15',
      strokeColor: '#0B0E14',
      strokeWidth: 4,
      shadowColor: 'rgba(0,0,0,0.8)',
      shadowBlur: 14,
      shadowOffsetY: 4,
      align: 'center',
      margin: { top: 10, right: 20, bottom: 10, left: 20 },
      lineHeight: 1.08,
      letterSpacing: 3,
      highlightColor: '#FACC15'
    },
    presetIn: 'textSlideUpFade',
    presetOut: 'textFadeUpOut'
  }),
  makeTextTemplate({
    id: 'chapterMarker',
    label: 'Chapter Marker',
    cat: 'editorial',
    description: 'Penanda bab/segmen dengan nomor besar dan judul pendek.',
    sample: '01 BAB',
    isPro: false,
    textProps: {
      text: '01\nPERSIAPAN ALAT',
      fontFamily: 'Syne',
      fontFallback: 'Montserrat, sans-serif',
      fontSize: 60,
      fontWeight: '800',
      textCase: 'upper',
      color: '#FFFFFF',
      strokeWidth: 0,
      shadowColor: 'rgba(0,0,0,0.65)',
      shadowBlur: 12,
      shadowOffsetY: 3,
      align: 'left',
      margin: { top: 12, right: 24, bottom: 12, left: 24 },
      lineHeight: 1.12,
      letterSpacing: 2
    },
    presetIn: 'textSlideLeftIn',
    presetOut: 'textSlideLeftOut',
    shapes: [
      {
        id: 'chap_badge',
        label: 'Chapter Marker Line',
        shapeType: 'rectangle',
        dx: -180,
        dy: -34,
        width: 110,
        height: 10,
        fillColor: '#A3FF12',
        cornerRadius: 5,
        opacity: 1,
        zOffset: -1,
        presetIn: 'slideInLeft',
        presetOut: 'slideOutLeft',
        inFrames: 16,
        outFrames: 12
      }
    ]
  }),
  makeTextTemplate({
    id: 'sectionDivider',
    label: 'Section Divider',
    cat: 'editorial',
    description: 'Judul bagian dengan garis pemisah dan subjudul kecil.',
    sample: '— BAB —',
    isPro: false,
    textProps: {
      text: 'BAGIAN DUA\nPendalaman Teknik',
      fontFamily: 'Raleway',
      fontFallback: 'sans-serif',
      fontSize: 52,
      fontWeight: '700',
      color: '#FFFFFF',
      strokeWidth: 0,
      shadowColor: 'rgba(0,0,0,0.6)',
      shadowBlur: 10,
      shadowOffsetY: 2,
      align: 'center',
      margin: { top: 14, right: 24, bottom: 14, left: 24 },
      lineHeight: 1.38,
      letterSpacing: 3
    },
    presetIn: 'fadeIn',
    presetOut: 'fadeOut',
    shapes: [
      {
        id: 'sec_divider_line',
        label: 'Section Divider Line',
        shapeType: 'line',
        dx: 0,
        dy: 0,
        width: 480,
        height: 4,
        fillColor: '#A3FF12',
        strokeColor: '#A3FF12',
        strokeWidth: 3,
        opacity: 0.9,
        zOffset: -1,
        presetIn: 'zoomIn',
        presetOut: 'zoomOut',
        inFrames: 18,
        outFrames: 14
      }
    ]
  }),
  makeTextTemplate({
    id: 'bulletList',
    label: 'Bullet List',
    cat: 'captions',
    description: 'Daftar poin dengan nomor atau bullet yang muncul bertahap.',
    sample: '• 1\n• 2',
    isPro: false,
    textAnimUnit: 'char',
    defaultTransform: { xRatio: -0.10 },
    textProps: {
      text: '• Atur pencahayaan utama\n• Kunci fokus kamera\n• Rekam audio bersih',
      fontFamily: 'Plus Jakarta Sans',
      fontFallback: 'system-ui, sans-serif',
      fontSize: 40,
      fontWeight: '700',
      color: '#F8FAFC',
      strokeWidth: 0,
      shadowColor: 'rgba(0,0,0,0.75)',
      shadowBlur: 8,
      shadowOffsetY: 2,
      bgEnabled: true,
      bgColor: '#0F172A',
      bgOpacity: 0.78,
      bgRadius: 16,
      bgPadding: 20,
      align: 'left',
      margin: { top: 12, right: 24, bottom: 12, left: 24 },
      lineHeight: 1.42,
      letterSpacing: 0
    },
    presetIn: 'textSlideUpFade',
    presetOut: 'textFadeDown',
    shapes: [
      {
        id: 'bullet_accent_bar',
        label: 'Bullet Accent Bar',
        shapeType: 'rectangle',
        dx: -265,
        dy: 0,
        width: 8,
        height: 170,
        fillColor: '#34D399',
        cornerRadius: 4,
        opacity: 1,
        zOffset: -1,
        presetIn: 'slideInUp',
        presetOut: 'slideOutDown',
        inFrames: 16,
        outFrames: 14
      }
    ]
  }),
  makeTextTemplate({
    id: 'stepTutorial',
    label: 'Step Tutorial',
    cat: 'captions',
    description: 'Nomor langkah besar, judul instruksi, dan deskripsi singkat.',
    sample: 'STEP 01',
    isPro: true,
    defaultTransform: { yRatio: -0.18 },
    textProps: {
      text: 'LANGKAH 01 · IMPORT KLIP\nPilih video utama ke timeline',
      fontFamily: 'Rubik',
      fontFallback: 'system-ui, sans-serif',
      fontSize: 44,
      fontWeight: '700',
      color: '#FFFFFF',
      strokeWidth: 0,
      shadowBlur: 8,
      align: 'left',
      margin: { top: 12, right: 24, bottom: 12, left: 28 },
      lineHeight: 1.28,
      letterSpacing: 0
    },
    presetIn: 'textPopBounce',
    presetOut: 'textFadeUpOut',
    shapes: [
      {
        id: 'step_panel',
        label: 'Step Tutorial Card',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        width: 580,
        height: 132,
        fillColor: '#0F172A',
        strokeColor: '#A3FF12',
        strokeWidth: 2,
        cornerRadius: 18,
        opacity: 0.92,
        zOffset: -2,
        presetIn: 'slideInDown',
        presetOut: 'slideOutUp',
        inFrames: 16,
        outFrames: 14
      },
      {
        id: 'step_dot',
        label: 'Step Number Circle',
        shapeType: 'circle',
        dx: -265,
        dy: -24,
        width: 34,
        height: 34,
        fillColor: '#A3FF12',
        opacity: 1,
        zOffset: -1,
        presetIn: 'popUp',
        presetOut: 'zoomOut',
        inFrames: 18,
        outFrames: 12
      }
    ]
  }),
  makeTextTemplate({
    id: 'questionHook',
    label: 'Question Hook',
    cat: 'titles',
    description: 'Pertanyaan pembuka untuk menarik perhatian; kata kunci disorot.',
    sample: 'KENAPA?',
    isPro: false,
    textProps: {
      text: 'KENAPA EDITING KAMU\nTERASA KURANG HIDUP?',
      fontFamily: 'Kanit',
      fontFallback: 'Arial Black, sans-serif',
      fontSize: 60,
      fontWeight: '700',
      italic: true,
      color: '#111827',
      strokeColor: '#FFFFFF',
      strokeWidth: 0,
      shadowBlur: 0,
      align: 'center',
      margin: { top: 12, right: 26, bottom: 12, left: 26 },
      lineHeight: 1.2,
      letterSpacing: 1,
      highlightColor: '#FDE047'
    },
    presetIn: 'textDropBounce',
    presetOut: 'textZoomFadeOut',
    shapes: [
      {
        id: 'hook_highlight_pill',
        label: 'Question Highlight Pill',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        width: 620,
        height: 160,
        fillColor: '#FDE047',
        strokeColor: '#111827',
        strokeWidth: 4,
        cornerRadius: 20,
        opacity: 1,
        zOffset: -1,
        presetIn: 'bounceIn',
        presetOut: 'shrinkBounceOut',
        inFrames: 16,
        outFrames: 14
      }
    ]
  }),
  makeTextTemplate({
    id: 'callToAction',
    label: 'Call To Action',
    cat: 'social',
    description: 'Ajakan subscribe/follow/klik dengan tombol visual dekoratif.',
    sample: 'FOLLOW',
    isPro: true,
    defaultTransform: { yRatio: 0.28 },
    textProps: {
      text: 'IKUTI & SIMPAN TIPS INI →',
      fontFamily: 'Plus Jakarta Sans',
      fontFallback: 'system-ui, sans-serif',
      fontSize: 44,
      fontWeight: '800',
      textCase: 'upper',
      color: '#071018',
      strokeWidth: 0,
      shadowBlur: 0,
      align: 'center',
      margin: { top: 10, right: 26, bottom: 10, left: 26 },
      lineHeight: 1.15,
      letterSpacing: 1
    },
    presetIn: 'textPopBounce',
    presetOut: 'textFadeDown',
    shapes: [
      {
        id: 'cta_btn_bg',
        label: 'CTA Pill Button',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        width: 560,
        height: 86,
        fillColor: '#A3FF12',
        strokeColor: '#FFFFFF',
        strokeWidth: 3,
        cornerRadius: 43,
        opacity: 1,
        zOffset: -1,
        presetIn: 'rubberIn',
        presetOut: 'shrinkBounceOut',
        inFrames: 18,
        outFrames: 14
      }
    ]
  }),
  makeTextTemplate({
    id: 'subscribeButton',
    label: 'Subscribe Button',
    cat: 'social',
    description: 'Label subscribe bergaya tombol; ikon bel opsional.',
    sample: 'SUB 🔔',
    isPro: false,
    defaultTransform: { yRatio: 0.30 },
    textProps: {
      text: '▶  SUBSCRIBE  🔔',
      fontFamily: 'Montserrat',
      fontFallback: 'Arial, sans-serif',
      fontSize: 44,
      fontWeight: '900',
      textCase: 'upper',
      color: '#FFFFFF',
      strokeWidth: 0,
      shadowColor: 'rgba(0,0,0,0.45)',
      shadowBlur: 6,
      shadowOffsetY: 2,
      align: 'center',
      margin: { top: 8, right: 28, bottom: 8, left: 28 },
      lineHeight: 1.15,
      letterSpacing: 2
    },
    presetIn: 'textPopBounce',
    presetOut: 'textZoomFadeOut',
    shapes: [
      {
        id: 'sub_red_btn',
        label: 'Subscribe Button Red',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        width: 460,
        height: 86,
        fillColor: '#EF4444',
        strokeColor: '#FFFFFF',
        strokeWidth: 3,
        cornerRadius: 44,
        opacity: 1,
        zOffset: -1,
        presetIn: 'bounceIn',
        presetOut: 'shrinkBounceOut',
        inFrames: 16,
        outFrames: 14
      }
    ]
  }),
  makeTextTemplate({
    id: 'socialHandle',
    label: 'Social Handle',
    cat: 'social',
    description: 'Username sosial media dengan ikon platform yang bisa diganti.',
    sample: '@USER',
    isPro: false,
    defaultTransform: { xRatio: -0.18, yRatio: 0.32 },
    textProps: {
      text: '@lukris.studio',
      fontFamily: 'Poppins',
      fontFallback: 'system-ui, sans-serif',
      fontSize: 40,
      fontWeight: '700',
      color: '#FFFFFF',
      strokeWidth: 0,
      shadowBlur: 6,
      align: 'left',
      margin: { top: 8, right: 24, bottom: 8, left: 48 },
      lineHeight: 1.15,
      letterSpacing: 0
    },
    presetIn: 'slideInLeft',
    presetOut: 'slideOutLeft',
    shapes: [
      {
        id: 'social_pill',
        label: 'Social Handle Pill',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        width: 450,
        height: 76,
        fillColor: '#111827',
        strokeColor: '#EC4899',
        strokeWidth: 3,
        cornerRadius: 38,
        opacity: 0.92,
        zOffset: -2,
        presetIn: 'slideInLeft',
        presetOut: 'slideOutLeft',
        inFrames: 16,
        outFrames: 14
      },
      {
        id: 'social_icon_dot',
        label: 'Platform Icon Badge',
        shapeType: 'circle',
        dx: -188,
        dy: 0,
        width: 44,
        height: 44,
        fillColor: '#EC4899',
        strokeColor: '#FFFFFF',
        strokeWidth: 2,
        opacity: 1,
        zOffset: -1,
        presetIn: 'popUp',
        presetOut: 'zoomOut',
        inFrames: 18,
        outFrames: 12
      }
    ]
  }),
  makeTextTemplate({
    id: 'locationPin',
    label: 'Location Pin',
    cat: 'social',
    description: 'Nama lokasi dengan ikon pin dan garis penunjuk.',
    sample: '📍 LOC',
    isPro: false,
    defaultTransform: { xRatio: -0.18, yRatio: -0.28 },
    textProps: {
      text: 'UBUD, BALI · INDONESIA',
      fontFamily: 'Plus Jakarta Sans',
      fontFallback: 'system-ui, sans-serif',
      fontSize: 38,
      fontWeight: '800',
      textCase: 'upper',
      color: '#FFFFFF',
      strokeWidth: 0,
      shadowColor: 'rgba(0,0,0,0.75)',
      shadowBlur: 8,
      shadowOffsetY: 2,
      align: 'left',
      margin: { top: 8, right: 20, bottom: 8, left: 42 },
      lineHeight: 1.15,
      letterSpacing: 1
    },
    presetIn: 'textSlideUpFade',
    presetOut: 'fadeOut',
    shapes: [
      {
        id: 'loc_pin_dot',
        label: 'Location Pin Marker',
        shapeType: 'circle',
        dx: -200,
        dy: 0,
        width: 28,
        height: 28,
        fillColor: '#EF4444',
        strokeColor: '#FFFFFF',
        strokeWidth: 3,
        opacity: 1,
        zOffset: -1,
        presetIn: 'bounceIn',
        presetOut: 'zoomOut',
        inFrames: 16,
        outFrames: 12
      },
      {
        id: 'loc_pointer_line',
        label: 'Location Pointer Line',
        shapeType: 'line',
        dx: -40,
        dy: 32,
        width: 340,
        height: 4,
        fillColor: '#FFFFFF',
        strokeColor: '#FFFFFF',
        strokeWidth: 3,
        opacity: 0.9,
        zOffset: -1,
        presetIn: 'slideInLeft',
        presetOut: 'slideOutLeft',
        inFrames: 18,
        outFrames: 12
      }
    ]
  }),
  makeTextTemplate({
    id: 'dateStamp',
    label: 'Date Stamp',
    cat: 'captions',
    description: 'Tanggal bergaya kamera atau arsip; format tanggal dapat diedit.',
    sample: '28/11',
    isPro: false,
    defaultTransform: { xRatio: 0.26, yRatio: 0.34 },
    textProps: {
      text: '28 NOV 2026  ·  14:30',
      fontFamily: 'JetBrains Mono',
      fontFallback: 'Consolas, monospace',
      fontSize: 36,
      fontWeight: '700',
      color: '#FB923C',
      strokeColor: '#1C1917',
      strokeWidth: 2,
      shadowColor: 'rgba(251,146,60,0.65)',
      shadowBlur: 10,
      shadowOffsetY: 0,
      align: 'right',
      margin: { top: 6, right: 16, bottom: 6, left: 16 },
      lineHeight: 1.15,
      letterSpacing: 2
    },
    presetIn: 'fadeIn',
    presetOut: 'fadeOut'
  }),
  makeTextTemplate({
    id: 'priceTag',
    label: 'Price Tag',
    cat: 'commerce',
    description: 'Harga besar dengan label diskon atau keterangan opsional.',
    sample: 'Rp 149K',
    isPro: true,
    defaultTransform: { xRatio: 0.22, yRatio: 0.20 },
    textProps: {
      text: 'HEMAT 40%\nRp 149.000',
      fontFamily: 'Archivo Black',
      fontFallback: 'Arial Black, sans-serif',
      fontSize: 50,
      fontWeight: '400',
      color: '#FFFFFF',
      strokeColor: '#064E3B',
      strokeWidth: 3,
      shadowBlur: 6,
      align: 'center',
      margin: { top: 10, right: 24, bottom: 10, left: 32 },
      lineHeight: 1.18,
      letterSpacing: 1
    },
    presetIn: 'popUp',
    presetOut: 'shrinkBounceOut',
    shapes: [
      {
        id: 'price_card',
        label: 'Price Tag Body',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        width: 390,
        height: 148,
        fillColor: '#10B981',
        strokeColor: '#ECFDF5',
        strokeWidth: 3,
        cornerRadius: 20,
        opacity: 0.96,
        zOffset: -2,
        presetIn: 'bounceIn',
        presetOut: 'shrinkBounceOut',
        inFrames: 16,
        outFrames: 14
      },
      {
        id: 'price_hole_dot',
        label: 'Price Tag Eyelet',
        shapeType: 'circle',
        dx: -162,
        dy: -44,
        width: 18,
        height: 18,
        fillColor: '#ECFDF5',
        opacity: 1,
        zOffset: -1,
        presetIn: 'popUp',
        presetOut: 'fadeOut',
        inFrames: 16,
        outFrames: 12
      }
    ]
  }),
  makeTextTemplate({
    id: 'beforeAfter',
    label: 'Before After',
    cat: 'commerce',
    description: 'Dua label pembanding sebelum/sesudah untuk video transformasi.',
    sample: 'BEFORE',
    isPro: false,
    defaultTransform: { yRatio: -0.30 },
    textProps: {
      text: 'BEFORE          |          AFTER',
      fontFamily: 'Oswald',
      fontFallback: 'Arial, sans-serif',
      fontSize: 48,
      fontWeight: '700',
      textCase: 'upper',
      color: '#FFFFFF',
      strokeColor: '#0F172A',
      strokeWidth: 3,
      shadowBlur: 8,
      align: 'center',
      margin: { top: 8, right: 24, bottom: 8, left: 24 },
      lineHeight: 1.15,
      letterSpacing: 3
    },
    presetIn: 'zoomIn',
    presetOut: 'fadeOut',
    shapes: [
      {
        id: 'ba_before_pill',
        label: 'Before Badge',
        shapeType: 'rectangle',
        dx: -190,
        dy: 0,
        width: 220,
        height: 68,
        fillColor: '#334155',
        strokeColor: '#94A3B8',
        strokeWidth: 2,
        cornerRadius: 12,
        opacity: 0.9,
        zOffset: -1,
        presetIn: 'slideInLeft',
        presetOut: 'slideOutLeft',
        inFrames: 14,
        outFrames: 12
      },
      {
        id: 'ba_after_pill',
        label: 'After Badge',
        shapeType: 'rectangle',
        dx: 190,
        dy: 0,
        width: 220,
        height: 68,
        fillColor: '#4D9900',
        strokeColor: '#A3FF12',
        strokeWidth: 2,
        cornerRadius: 12,
        opacity: 0.95,
        zOffset: -1,
        presetIn: 'slideInRight',
        presetOut: 'slideOutRight',
        inFrames: 14,
        outFrames: 12
      }
    ]
  }),
  makeTextTemplate({
    id: 'comparisonSplit',
    label: 'Comparison Split',
    cat: 'commerce',
    description: 'Dua kolom teks untuk membandingkan fitur atau pilihan.',
    sample: 'A vs B',
    isPro: true,
    textProps: {
      text: 'PAKET STANDAR      •      PAKET PRO\nHD 1080p                  4K 60fps + 3D',
      fontFamily: 'Plus Jakarta Sans',
      fontFallback: 'system-ui, sans-serif',
      fontSize: 38,
      fontWeight: '700',
      color: '#FFFFFF',
      strokeWidth: 0,
      shadowBlur: 6,
      align: 'center',
      margin: { top: 14, right: 28, bottom: 14, left: 28 },
      lineHeight: 1.45,
      letterSpacing: 0
    },
    presetIn: 'fadeIn',
    presetOut: 'fadeOut',
    shapes: [
      {
        id: 'cmp_left',
        label: 'Left Column Card',
        shapeType: 'rectangle',
        dx: -210,
        dy: 0,
        width: 360,
        height: 150,
        fillColor: '#1E293B',
        strokeColor: '#64748B',
        strokeWidth: 2,
        cornerRadius: 16,
        opacity: 0.88,
        zOffset: -1,
        presetIn: 'slideInLeft',
        presetOut: 'slideOutLeft',
        inFrames: 16,
        outFrames: 14
      },
      {
        id: 'cmp_right',
        label: 'Right Column Card',
        shapeType: 'rectangle',
        dx: 210,
        dy: 0,
        width: 360,
        height: 150,
        fillColor: '#1E3A05',
        strokeColor: '#A3FF12',
        strokeWidth: 3,
        cornerRadius: 16,
        opacity: 0.94,
        zOffset: -1,
        presetIn: 'slideInRight',
        presetOut: 'slideOutRight',
        inFrames: 16,
        outFrames: 14
      }
    ]
  }),
  makeTextTemplate({
    id: 'speechBubble',
    label: 'Speech Bubble',
    cat: 'social',
    description: 'Balon percakapan dengan ekor yang bisa diposisikan.',
    sample: '💬 HI!',
    isPro: false,
    defaultTransform: { xRatio: 0.14, yRatio: -0.18 },
    textProps: {
      text: 'Serius?! Cek hasil akhirnya!',
      fontFamily: 'Fredoka',
      fontFallback: 'Comic Sans MS, sans-serif',
      fontSize: 44,
      fontWeight: '700',
      color: '#0F172A',
      strokeWidth: 0,
      shadowBlur: 0,
      align: 'center',
      margin: { top: 10, right: 24, bottom: 10, left: 24 },
      lineHeight: 1.2,
      letterSpacing: 0
    },
    presetIn: 'textPopBounce',
    presetOut: 'textZoomFadeOut',
    shapes: [
      {
        id: 'bubble_body',
        label: 'Speech Bubble Body',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        width: 480,
        height: 104,
        fillColor: '#FFFFFF',
        strokeColor: '#0F172A',
        strokeWidth: 4,
        cornerRadius: 42,
        opacity: 1,
        zOffset: -1,
        presetIn: 'bounceIn',
        presetOut: 'shrinkBounceOut',
        inFrames: 16,
        outFrames: 14
      },
      {
        id: 'bubble_tail',
        label: 'Speech Bubble Tail',
        shapeType: 'circle',
        dx: -155,
        dy: 62,
        width: 28,
        height: 28,
        fillColor: '#FFFFFF',
        strokeColor: '#0F172A',
        strokeWidth: 4,
        opacity: 1,
        zOffset: -2,
        presetIn: 'popUp',
        presetOut: 'zoomOut',
        inFrames: 18,
        outFrames: 12
      }
    ]
  }),
  makeTextTemplate({
    id: 'handwrittenNote',
    label: 'Handwritten Note',
    cat: 'stylized',
    description: 'Catatan tulisan tangan dengan latar kertas lembut.',
    sample: 'Note',
    isPro: false,
    textProps: {
      text: 'Catatan Penting:\nJangan lupa bawa tripod!',
      fontFamily: 'Indie Flower',
      fontFallback: 'Comic Sans MS, cursive',
      fontSize: 48,
      fontWeight: '400',
      color: '#1E293B',
      strokeWidth: 0,
      shadowBlur: 0,
      align: 'left',
      margin: { top: 14, right: 24, bottom: 14, left: 24 },
      lineHeight: 1.28,
      letterSpacing: 0
    },
    presetIn: 'swingIn',
    presetOut: 'fadeOut',
    shapes: [
      {
        id: 'note_paper',
        label: 'Sticky Note Paper',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        width: 490,
        height: 170,
        fillColor: '#FEF9C3',
        strokeColor: '#EAB308',
        strokeWidth: 2,
        cornerRadius: 10,
        opacity: 0.98,
        rotation: -1.5,
        zOffset: -2,
        presetIn: 'swingIn',
        presetOut: 'swingOut',
        inFrames: 16,
        outFrames: 14
      },
      {
        id: 'note_tape',
        label: 'Paper Masking Tape',
        shapeType: 'rectangle',
        dx: 0,
        dy: -84,
        width: 110,
        height: 22,
        fillColor: '#D4FF7A',
        opacity: 0.85,
        zOffset: -1,
        presetIn: 'fadeIn',
        presetOut: 'fadeOut',
        inFrames: 16,
        outFrames: 12
      }
    ]
  }),
  makeTextTemplate({
    id: 'markerHighlight',
    label: 'Marker Highlight',
    cat: 'stylized',
    description: 'Teks dengan coretan stabilo di belakang kata penting.',
    sample: 'MARK!',
    isPro: false,
    textProps: {
      text: 'RAHASIA LIGHTING PRO',
      fontFamily: 'Permanent Marker',
      fontFallback: 'Impact, cursive',
      fontSize: 56,
      fontWeight: '400',
      color: '#0F172A',
      strokeWidth: 0,
      shadowBlur: 0,
      align: 'center',
      margin: { top: 8, right: 22, bottom: 8, left: 22 },
      lineHeight: 1.15,
      letterSpacing: 1,
      highlightColor: '#A3E635'
    },
    presetIn: 'textSlideLeftIn',
    presetOut: 'textSlideRightOut',
    shapes: [
      {
        id: 'highlighter_stroke',
        label: 'Highlighter Brush Bar',
        shapeType: 'rectangle',
        dx: 0,
        dy: 4,
        width: 590,
        height: 62,
        fillColor: '#A3E635',
        cornerRadius: 8,
        opacity: 0.94,
        rotation: -1.2,
        zOffset: -1,
        presetIn: 'slideInLeft',
        presetOut: 'slideOutRight',
        inFrames: 15,
        outFrames: 12
      }
    ]
  }),
  makeTextTemplate({
    id: 'chalkboard',
    label: 'Chalkboard',
    cat: 'stylized',
    description: 'Teks papan tulis dengan tekstur kapur.',
    sample: 'CHALK',
    isPro: false,
    textProps: {
      text: 'Menu Spesial Hari Ini\nKopi Susu · Croissant',
      fontFamily: 'Amatic SC',
      fontFallback: 'Trebuchet MS, cursive',
      fontSize: 64,
      fontWeight: '700',
      color: '#F1F5F9',
      strokeColor: 'rgba(255,255,255,0.35)',
      strokeWidth: 1,
      shadowColor: 'rgba(255,255,255,0.4)',
      shadowBlur: 6,
      shadowOffsetY: 0,
      align: 'center',
      margin: { top: 14, right: 26, bottom: 14, left: 26 },
      lineHeight: 1.18,
      letterSpacing: 2
    },
    presetIn: 'fadeIn',
    presetOut: 'fadeOut',
    shapes: [
      {
        id: 'chalk_board_bg',
        label: 'Chalkboard Slate',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        width: 560,
        height: 190,
        fillColor: '#1E2923',
        strokeColor: '#92400E',
        strokeWidth: 8,
        cornerRadius: 12,
        opacity: 0.96,
        zOffset: -1,
        presetIn: 'fadeIn',
        presetOut: 'fadeOut',
        inFrames: 16,
        outFrames: 14
      }
    ]
  }),
  makeTextTemplate({
    id: 'paperCut',
    label: 'Paper Cut',
    cat: 'stylized',
    description: 'Tipografi berlapis seperti potongan kertas.',
    sample: 'CUT',
    isPro: true,
    textProps: {
      text: 'CRAFT STUDIO',
      fontFamily: 'Titan One',
      fontFallback: 'Arial Black, sans-serif',
      fontSize: 66,
      fontWeight: '400',
      color: '#FFFBEB',
      strokeColor: '#0F172A',
      strokeWidth: 5,
      shadowColor: '#F43F5E',
      shadowBlur: 0,
      shadowOffsetX: 6,
      shadowOffsetY: 8,
      align: 'center',
      margin: { top: 12, right: 24, bottom: 12, left: 24 },
      lineHeight: 1.15,
      letterSpacing: 2
    },
    presetIn: 'textDropBounce',
    presetOut: 'textZoomFadeOut',
    shapes: [
      {
        id: 'paper_back_layer',
        label: 'Paper Shadow Layer',
        shapeType: 'rectangle',
        dx: 12,
        dy: 12,
        width: 540,
        height: 122,
        fillColor: '#F43F5E',
        cornerRadius: 18,
        opacity: 0.95,
        zOffset: -2,
        presetIn: 'slideInLeft',
        presetOut: 'slideOutRight',
        inFrames: 18,
        outFrames: 14
      },
      {
        id: 'paper_front_layer',
        label: 'Paper Top Layer',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        width: 540,
        height: 122,
        fillColor: '#76D900',
        strokeColor: '#FFFFFF',
        strokeWidth: 3,
        cornerRadius: 18,
        opacity: 0.96,
        zOffset: -1,
        presetIn: 'popUp',
        presetOut: 'zoomOut',
        inFrames: 16,
        outFrames: 14
      }
    ]
  }),
  makeTextTemplate({
    id: 'y2kChrome',
    label: 'Y2K Chrome',
    cat: 'stylized',
    description: 'Huruf metalik krom dengan nuansa futuristik awal 2000-an.',
    sample: 'Y2K✦',
    isPro: true,
    textProps: {
      text: 'FUTURE 2000',
      fontFamily: 'Righteous',
      fontFallback: 'Impact, sans-serif',
      fontSize: 68,
      fontWeight: '400',
      italic: true,
      textCase: 'upper',
      color: '#F8FAFC',
      gradientEnabled: true,
      gradientColor2: '#94A3B8',
      strokeColor: '#1E293B',
      strokeWidth: 6,
      shadowColor: '#A3FF12',
      shadowBlur: 18,
      shadowOffsetY: 5,
      align: 'center',
      margin: { top: 12, right: 26, bottom: 12, left: 26 },
      lineHeight: 1.15,
      letterSpacing: 3,
      curve: -12
    },
    presetIn: 'textFlipUp3D',
    presetOut: 'textFlipDown3D',
    shapes: [
      {
        id: 'y2k_orbit',
        label: 'Y2K Chrome Ellipse',
        shapeType: 'ellipse',
        dx: 0,
        dy: 0,
        width: 620,
        height: 132,
        fillColor: '#0F172A',
        strokeColor: '#E2E8F0',
        strokeWidth: 4,
        opacity: 0.55,
        rotation: -6,
        zOffset: -1,
        presetIn: 'tilt3DIn',
        presetOut: 'tilt3DOut',
        inFrames: 18,
        outFrames: 14
      }
    ]
  }),
  makeTextTemplate({
    id: 'pixelArcade',
    label: 'Pixel Arcade',
    cat: 'stylized',
    description: 'Teks pixel untuk tema retro game dan arcade.',
    sample: '8-BIT',
    isPro: true,
    textProps: {
      text: 'LEVEL UP! +1000',
      fontFamily: 'Press Start 2P',
      fontFallback: 'Courier New, monospace',
      fontSize: 38,
      fontWeight: '400',
      textCase: 'upper',
      color: '#4ADE80',
      strokeColor: '#052E16',
      strokeWidth: 6,
      shadowColor: '#FACC15',
      shadowBlur: 0,
      shadowOffsetX: 4,
      shadowOffsetY: 4,
      align: 'center',
      margin: { top: 12, right: 20, bottom: 12, left: 20 },
      lineHeight: 1.35,
      letterSpacing: 2
    },
    presetIn: 'bounceIn',
    presetOut: 'zoomOut',
    shapes: [
      {
        id: 'pixel_hud',
        label: 'Arcade HUD Frame',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        width: 620,
        height: 110,
        fillColor: '#090D16',
        strokeColor: '#FACC15',
        strokeWidth: 5,
        cornerRadius: 0,
        opacity: 0.9,
        zOffset: -1,
        presetIn: 'popUp',
        presetOut: 'shrinkBounceOut',
        inFrames: 14,
        outFrames: 12
      }
    ]
  }),
  makeTextTemplate({
    id: 'luxuryEditorial',
    label: 'Luxury Editorial',
    cat: 'editorial',
    description: 'Layout editorial majalah dengan serif, nomor edisi, dan garis halus.',
    sample: 'VOGUE',
    isPro: true,
    textProps: {
      text: 'ISSUE NO. 09\nAUTUMN LOOKBOOK',
      fontFamily: 'Abril Fatface',
      fontFallback: 'Georgia, serif',
      fontSize: 56,
      fontWeight: '400',
      textCase: 'upper',
      color: '#FAF7F2',
      strokeWidth: 0,
      shadowColor: 'rgba(0,0,0,0.65)',
      shadowBlur: 12,
      shadowOffsetY: 3,
      align: 'center',
      margin: { top: 16, right: 28, bottom: 16, left: 28 },
      lineHeight: 1.24,
      letterSpacing: 4
    },
    presetIn: 'fadeIn',
    presetOut: 'fadeOut',
    shapes: [
      {
        id: 'ed_top_rule',
        label: 'Editorial Top Hairline',
        shapeType: 'line',
        dx: 0,
        dy: -84,
        width: 480,
        height: 2,
        fillColor: '#F5EFE6',
        strokeColor: '#F5EFE6',
        strokeWidth: 2,
        opacity: 0.85,
        zOffset: -1,
        presetIn: 'slideInLeft',
        presetOut: 'fadeOut',
        inFrames: 18,
        outFrames: 14
      },
      {
        id: 'ed_bot_rule',
        label: 'Editorial Bottom Hairline',
        shapeType: 'line',
        dx: 0,
        dy: 84,
        width: 480,
        height: 2,
        fillColor: '#F5EFE6',
        strokeColor: '#F5EFE6',
        strokeWidth: 2,
        opacity: 0.85,
        zOffset: -1,
        presetIn: 'slideInRight',
        presetOut: 'fadeOut',
        inFrames: 18,
        outFrames: 14
      }
    ]
  }),
  makeTextTemplate({
    id: 'weddingScript',
    label: 'Wedding Script',
    cat: 'editorial',
    description: 'Tulisan script elegan untuk momen romantis/pernikahan.',
    sample: 'Forever',
    isPro: false,
    textProps: {
      text: 'Raisa & Ardi\nForever Begins Today',
      fontFamily: 'Great Vibes',
      fontFallback: 'Brush Script MT, cursive',
      fontSize: 66,
      fontWeight: '400',
      color: '#FFF1F2',
      strokeColor: '#881337',
      strokeWidth: 1,
      shadowColor: 'rgba(244,114,182,0.55)',
      shadowBlur: 14,
      shadowOffsetY: 3,
      align: 'center',
      margin: { top: 14, right: 24, bottom: 14, left: 24 },
      lineHeight: 1.26,
      letterSpacing: 1
    },
    presetIn: 'fadeIn',
    presetOut: 'fadeOut',
    shapes: [
      {
        id: 'wedding_rule',
        label: 'Wedding Rose Rule',
        shapeType: 'line',
        dx: 0,
        dy: 78,
        width: 300,
        height: 3,
        fillColor: '#FBCFE8',
        strokeColor: '#FBCFE8',
        strokeWidth: 2,
        opacity: 0.85,
        zOffset: -1,
        presetIn: 'zoomIn',
        presetOut: 'fadeOut',
        inFrames: 18,
        outFrames: 14
      }
    ]
  }),
  makeTextTemplate({
    id: 'kidsPlayful',
    label: 'Kids Playful',
    cat: 'stylized',
    description: 'Huruf bulat ceria dengan warna pastel dan bentuk dekoratif.',
    sample: 'YAY!',
    isPro: false,
    textProps: {
      text: 'BELAJAR SERU!',
      fontFamily: 'Fredoka',
      fontFallback: 'Comic Sans MS, sans-serif',
      fontSize: 62,
      fontWeight: '700',
      color: '#FFFFFF',
      gradientEnabled: true,
      gradientColor2: '#FDE047',
      strokeColor: '#7C3AED',
      strokeWidth: 7,
      shadowColor: 'rgba(124,58,237,0.55)',
      shadowBlur: 10,
      shadowOffsetY: 4,
      align: 'center',
      margin: { top: 10, right: 24, bottom: 10, left: 24 },
      lineHeight: 1.15,
      letterSpacing: 1,
      curve: 18
    },
    presetIn: 'textDropBounce',
    presetOut: 'textZoomFadeOut',
    shapes: [
      {
        id: 'kids_pill',
        label: 'Pastel Pill Shape',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        width: 520,
        height: 112,
        fillColor: '#F472B6',
        strokeColor: '#FEF08A',
        strokeWidth: 4,
        cornerRadius: 48,
        opacity: 0.92,
        zOffset: -2,
        presetIn: 'bounceIn',
        presetOut: 'shrinkBounceOut',
        inFrames: 16,
        outFrames: 14
      },
      {
        id: 'kids_dot',
        label: 'Playful Accent Dot',
        shapeType: 'circle',
        dx: 248,
        dy: -44,
        width: 34,
        height: 34,
        fillColor: '#A3FF12',
        strokeColor: '#FFFFFF',
        strokeWidth: 3,
        opacity: 1,
        zOffset: -1,
        presetIn: 'popUp',
        presetOut: 'zoomOut',
        inFrames: 18,
        outFrames: 12
      }
    ]
  }),
  makeTextTemplate({
    id: 'minimalMonochrome',
    label: 'Minimal Monochrome',
    cat: 'titles',
    description: 'Tipografi hitam-putih tanpa dekorasi berlebihan.',
    sample: 'MONO',
    isPro: false,
    textProps: {
      text: 'LESS IS MORE',
      fontFamily: 'Space Grotesk',
      fontFallback: 'Helvetica, Arial, sans-serif',
      fontSize: 56,
      fontWeight: '700',
      textCase: 'upper',
      color: '#111111',
      strokeWidth: 0,
      shadowBlur: 0,
      bgEnabled: true,
      bgColor: '#FFFFFF',
      bgOpacity: 0.96,
      bgRadius: 2,
      bgPadding: 18,
      bgStrokeColor: '#111111',
      bgStrokeWidth: 2,
      align: 'center',
      margin: { top: 8, right: 24, bottom: 8, left: 24 },
      lineHeight: 1.15,
      letterSpacing: 5
    },
    presetIn: 'fadeIn',
    presetOut: 'fadeOut'
  }),
  makeTextTemplate({
    id: 'verticalStory',
    label: 'Vertical Story',
    cat: 'social',
    description: 'Judul vertikal untuk story/short video; aman di area layar ponsel.',
    sample: 'REELS',
    isPro: false,
    defaultTransform: { yRatio: -0.22 },
    textProps: {
      text: '3 TIPS CEPAT\nUNTUK REELS VIRAL',
      fontFamily: 'Poppins',
      fontFallback: 'system-ui, sans-serif',
      fontSize: 52,
      fontWeight: '800',
      textCase: 'upper',
      color: '#FFFFFF',
      strokeColor: '#0F172A',
      strokeWidth: 5,
      shadowColor: 'rgba(0,0,0,0.75)',
      shadowBlur: 12,
      shadowOffsetY: 4,
      align: 'center',
      margin: { top: 12, right: 36, bottom: 12, left: 36 },
      lineHeight: 1.2,
      letterSpacing: 1
    },
    presetIn: 'textPopBounce',
    presetOut: 'textFadeUpOut',
    shapes: [
      {
        id: 'story_accent_pill',
        label: 'Story Safe Accent Bar',
        shapeType: 'rectangle',
        dx: 0,
        dy: -84,
        width: 140,
        height: 10,
        fillColor: '#A3FF12',
        cornerRadius: 5,
        opacity: 1,
        zOffset: -1,
        presetIn: 'zoomIn',
        presetOut: 'zoomOut',
        inFrames: 16,
        outFrames: 12
      }
    ]
  }),
  makeTextTemplate({
    id: 'endScreen',
    label: 'End Screen',
    cat: 'social',
    description: 'Judul penutup dengan ruang rekomendasi video dan ajakan mengikuti kanal.',
    sample: 'NEXT ▶',
    isPro: true,
    defaultTransform: { yRatio: -0.28 },
    textProps: {
      text: 'TERIMA KASIH SUDAH MENONTON\nTONTON VIDEO BERIKUTNYA ↓',
      fontFamily: 'Montserrat',
      fontFallback: 'sans-serif',
      fontSize: 42,
      fontWeight: '800',
      textCase: 'upper',
      color: '#FFFFFF',
      strokeWidth: 0,
      shadowColor: 'rgba(0,0,0,0.65)',
      shadowBlur: 10,
      shadowOffsetY: 3,
      align: 'center',
      margin: { top: 10, right: 24, bottom: 10, left: 24 },
      lineHeight: 1.25,
      letterSpacing: 2
    },
    presetIn: 'fadeIn',
    presetOut: 'fadeOut',
    shapes: [
      {
        id: 'end_slot_left',
        label: 'End Screen Video Slot 1',
        shapeType: 'rectangle',
        dx: -185,
        dy: 175,
        width: 310,
        height: 176,
        fillColor: '#0F172A',
        strokeColor: '#A3FF12',
        strokeWidth: 3,
        cornerRadius: 16,
        opacity: 0.78,
        zOffset: -1,
        presetIn: 'slideInUp',
        presetOut: 'slideOutDown',
        inFrames: 18,
        outFrames: 14
      },
      {
        id: 'end_slot_right',
        label: 'End Screen Video Slot 2',
        shapeType: 'rectangle',
        dx: 185,
        dy: 175,
        width: 310,
        height: 176,
        fillColor: '#0F172A',
        strokeColor: '#A78BFA',
        strokeWidth: 3,
        cornerRadius: 16,
        opacity: 0.78,
        zOffset: -1,
        presetIn: 'slideInUp',
        presetOut: 'slideOutDown',
        inFrames: 18,
        outFrames: 14
      }
    ]
  }),
  makeTextTemplate({
    id: 'filmCredits',
    label: 'Film Credits',
    cat: 'editorial',
    description: 'Kredit akhir bergulir atau bertingkat dengan tipografi sederhana.',
    sample: 'CREDITS',
    isPro: false,
    textProps: {
      text: 'DIRECTED BY\nARIFIN STUDIO\n\nCOLOR & VFX\nLUKRIS STUDIO TEAM',
      fontFamily: 'Cormorant Garamond',
      fontFallback: 'Georgia, serif',
      fontSize: 42,
      fontWeight: '700',
      textCase: 'upper',
      color: '#F5F5F4',
      strokeWidth: 0,
      shadowColor: 'rgba(0,0,0,0.85)',
      shadowBlur: 8,
      shadowOffsetY: 2,
      align: 'center',
      margin: { top: 18, right: 24, bottom: 18, left: 24 },
      lineHeight: 1.4,
      letterSpacing: 4
    },
    presetIn: 'textSlideUpFade',
    presetOut: 'textFadeUpOut'
  }),
  makeTextTemplate({
    id: 'podcastQuote',
    label: 'Podcast Quote',
    cat: 'broadcast',
    description: 'Kutipan narasumber dengan nama dan label episode.',
    sample: 'EP. 42',
    isPro: true,
    textProps: {
      text: 'EP. 42 · “Kreativitas lahir dari batasan.”\n— Bintang Tamu',
      fontFamily: 'Merriweather',
      fontFallback: 'Georgia, serif',
      fontSize: 40,
      fontWeight: '700',
      color: '#F8FAFC',
      strokeWidth: 0,
      shadowBlur: 6,
      align: 'left',
      margin: { top: 14, right: 26, bottom: 14, left: 32 },
      lineHeight: 1.35,
      letterSpacing: 0
    },
    presetIn: 'slideInUp',
    presetOut: 'fadeOut',
    shapes: [
      {
        id: 'podq_panel',
        label: 'Podcast Quote Panel',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        width: 680,
        height: 158,
        fillColor: '#1E1B4B',
        strokeColor: '#F472B6',
        strokeWidth: 2,
        cornerRadius: 20,
        opacity: 0.92,
        zOffset: -2,
        presetIn: 'slideInUp',
        presetOut: 'slideOutDown',
        inFrames: 16,
        outFrames: 14
      },
      {
        id: 'podq_bar',
        label: 'Podcast Accent Stripe',
        shapeType: 'rectangle',
        dx: -326,
        dy: 0,
        width: 10,
        height: 118,
        fillColor: '#F472B6',
        cornerRadius: 5,
        opacity: 1,
        zOffset: -1,
        presetIn: 'slideInUp',
        presetOut: 'fadeOut',
        inFrames: 18,
        outFrames: 12
      }
    ]
  }),
  makeTextTemplate({
    id: 'mapRouteLabel',
    label: 'Map Route Label',
    cat: 'social',
    description: 'Nama tempat dan jarak/rute untuk video perjalanan.',
    sample: '12 KM →',
    isPro: true,
    defaultTransform: { yRatio: 0.24 },
    textProps: {
      text: 'BANDUNG  →  LEMBANG  ·  14 KM',
      fontFamily: 'Space Grotesk',
      fontFallback: 'system-ui, sans-serif',
      fontSize: 38,
      fontWeight: '700',
      textCase: 'upper',
      color: '#F8FAFC',
      strokeWidth: 0,
      shadowBlur: 6,
      align: 'center',
      margin: { top: 10, right: 32, bottom: 10, left: 32 },
      lineHeight: 1.2,
      letterSpacing: 1
    },
    presetIn: 'slideInLeft',
    presetOut: 'slideOutRight',
    shapes: [
      {
        id: 'route_pill',
        label: 'Route Label Pill',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        width: 620,
        height: 82,
        fillColor: '#0F172A',
        strokeColor: '#34D399',
        strokeWidth: 3,
        cornerRadius: 41,
        opacity: 0.92,
        zOffset: -2,
        presetIn: 'slideInLeft',
        presetOut: 'slideOutRight',
        inFrames: 16,
        outFrames: 14
      },
      {
        id: 'route_dot_start',
        label: 'Route Origin Pin',
        shapeType: 'circle',
        dx: -272,
        dy: 0,
        width: 22,
        height: 22,
        fillColor: '#34D399',
        strokeColor: '#FFFFFF',
        strokeWidth: 2,
        opacity: 1,
        zOffset: -1,
        presetIn: 'popUp',
        presetOut: 'zoomOut',
        inFrames: 18,
        outFrames: 12
      },
      {
        id: 'route_dot_end',
        label: 'Route Destination Pin',
        shapeType: 'circle',
        dx: 272,
        dy: 0,
        width: 22,
        height: 22,
        fillColor: '#A3FF12',
        strokeColor: '#FFFFFF',
        strokeWidth: 2,
        opacity: 1,
        zOffset: -1,
        presetIn: 'popUp',
        presetOut: 'zoomOut',
        inFrames: 18,
        outFrames: 12
      }
    ]
  }),
  makeTextTemplate({
    id: 'breakingUpdate',
    label: 'Breaking Update',
    cat: 'broadcast',
    description: 'Headline update cepat dengan ticker dan label waktu.',
    sample: 'UPDATE',
    isPro: true,
    defaultTransform: { yRatio: 0.34 },
    textProps: {
      text: '14:30 WIB  |  UPDATE CEPAT TERKINI',
      fontFamily: 'Barlow Condensed',
      fontFallback: 'Arial Narrow, sans-serif',
      fontSize: 44,
      fontWeight: '700',
      textCase: 'upper',
      color: '#FFFFFF',
      strokeWidth: 0,
      shadowBlur: 4,
      align: 'left',
      margin: { top: 8, right: 24, bottom: 8, left: 24 },
      lineHeight: 1.15,
      letterSpacing: 1
    },
    presetIn: 'slideInRight',
    presetOut: 'slideOutLeft',
    shapes: [
      {
        id: 'ticker_bar',
        label: 'Breaking Ticker Strip',
        shapeType: 'rectangle',
        dx: 0,
        dy: 0,
        widthRatio: 0.92,
        width: 980,
        height: 76,
        fillColor: '#991B1B',
        strokeColor: '#FCA5A5',
        strokeWidth: 2,
        cornerRadius: 8,
        opacity: 0.96,
        zOffset: -2,
        presetIn: 'slideInRight',
        presetOut: 'slideOutLeft',
        inFrames: 14,
        outFrames: 12
      },
      {
        id: 'ticker_time_pill',
        label: 'Ticker Time Accent',
        shapeType: 'rectangle',
        dx: -365,
        dy: 0,
        width: 150,
        height: 76,
        fillColor: '#FACC15',
        cornerRadius: 8,
        opacity: 0.98,
        zOffset: -1,
        presetIn: 'popUp',
        presetOut: 'fadeOut',
        inFrames: 16,
        outFrames: 12
      }
    ]
  })
];

export function resolveTextTemplate(idOrTpl) {
  if (!idOrTpl) return TEXT_TEMPLATES[0];
  if (typeof idOrTpl === 'object' && idOrTpl.textProps) return idOrTpl;
  const rawId = typeof idOrTpl === 'string' ? idOrTpl : idOrTpl.id;
  const canonicalId = LEGACY_TEXT_TEMPLATE_ALIASES[rawId] || rawId;
  return TEXT_TEMPLATES.find((t) => t.id === canonicalId) || TEXT_TEMPLATES[0];
}

export const FILTER_PRESETS = [
  { id: 'normal', cat: 'all', categoryLabel: 'Basic', label: 'Original', css: 'none', fx: { brightness: 0, contrast: 1, saturation: 1, temperature: 0, tint: 0, exposure: 0, highlights: 0, shadows: 0, fade: 0, vignette: 0 } },
  { id: 'cinema', cat: 'cinema', categoryLabel: 'Cinema', isPro: true, label: 'Cinema', css: 'contrast(1.22) saturate(0.88) hue-rotate(-6deg)', fx: { brightness: -0.05, contrast: 1.24, saturation: 0.88, temperature: -0.14, tint: 0, exposure: 0, highlights: -0.1, shadows: 0.08, fade: 0.06, vignette: 0.45 } },
  { id: 'teal', cat: 'cinema', categoryLabel: 'Cinema', isPro: true, label: 'Teal & Orange', css: 'contrast(1.16) saturate(1.1) hue-rotate(-10deg)', fx: { brightness: 0, contrast: 1.16, saturation: 1.04, temperature: -0.34, tint: -0.08, exposure: 0, highlights: 0, shadows: 0.1, fade: 0, vignette: 0.28 } },
  { id: 'emerald', cat: 'cinema', categoryLabel: 'Cinema', isPro: true, label: 'Emerald Film', css: 'contrast(1.15) saturate(0.92) hue-rotate(10deg)', fx: { brightness: -0.02, contrast: 1.18, saturation: 0.92, temperature: -0.22, tint: -0.16, exposure: 0.02, highlights: -0.08, shadows: 0.12, fade: 0.1, vignette: 0.36 } },
  { id: 'warm', cat: 'warm', categoryLabel: 'Warm', label: 'Warm Sunset', css: 'sepia(0.22) saturate(1.22) brightness(1.04)', fx: { brightness: 0.04, contrast: 1.08, saturation: 1.18, temperature: 0.36, tint: 0.06, exposure: 0.06, highlights: 0, shadows: 0.05, fade: 0, vignette: 0.16 } },
  { id: 'golden', cat: 'warm', categoryLabel: 'Warm', label: 'Golden Hour', css: 'sepia(0.18) brightness(1.1) saturate(1.3)', fx: { brightness: 0.08, contrast: 1.06, saturation: 1.26, temperature: 0.44, tint: -0.04, exposure: 0.12, highlights: 0.1, shadows: 0.12, fade: 0.05, vignette: 0.12 } },
  { id: 'vivid', cat: 'warm', categoryLabel: 'Warm', label: 'Vivid Pop', css: 'contrast(1.18) saturate(1.48) brightness(1.05)', fx: { brightness: 0.05, contrast: 1.18, saturation: 1.48, temperature: 0.08, tint: 0, exposure: 0.05, highlights: 0.05, shadows: 0.05, fade: 0, vignette: 0 } },
  { id: 'roseGold', cat: 'warm', categoryLabel: 'Warm', isPro: true, label: 'Rose Peach', css: 'saturate(1.15) brightness(1.06) hue-rotate(-8deg)', fx: { brightness: 0.06, contrast: 1.04, saturation: 1.12, temperature: 0.2, tint: 0.24, exposure: 0.05, highlights: 0.08, shadows: 0.1, fade: 0.08, vignette: 0.1 } },
  { id: 'noir', cat: 'bw', categoryLabel: 'Film B&W', isPro: true, label: 'Noir B&W', css: 'grayscale(1) contrast(1.42)', fx: { brightness: -0.04, contrast: 1.42, saturation: 0, temperature: 0, tint: 0, exposure: 0, highlights: 0.05, shadows: -0.1, fade: 0.04, vignette: 0.58 } },
  { id: 'vintage', cat: 'bw', categoryLabel: 'Film B&W', label: 'Vintage 90s', css: 'sepia(0.35) contrast(0.95) brightness(1.06)', fx: { brightness: 0.03, contrast: 0.94, saturation: 0.78, temperature: 0.24, tint: 0.08, exposure: 0, highlights: -0.15, shadows: 0.18, fade: 0.28, vignette: 0.35 } },
  { id: 'matte', cat: 'bw', categoryLabel: 'Film B&W', label: 'Matte Film', css: 'contrast(0.88) brightness(1.06) saturate(0.85)', fx: { brightness: 0.04, contrast: 0.9, saturation: 0.85, temperature: -0.06, tint: 0.05, exposure: 0, highlights: -0.12, shadows: 0.2, fade: 0.36, vignette: 0.22 } },
  { id: 'portra', cat: 'bw', categoryLabel: 'Film B&W', isPro: true, label: 'Kodak Film', css: 'contrast(1.05) saturate(1.12) sepia(0.1)', fx: { brightness: 0.03, contrast: 1.08, saturation: 1.1, temperature: 0.18, tint: 0.04, exposure: 0.04, highlights: -0.1, shadows: 0.14, fade: 0.16, vignette: 0.2 } },
  { id: 'cyberpunk', cat: 'neon', categoryLabel: 'Neon', isPro: true, label: 'Cyber Neon', css: 'contrast(1.28) saturate(1.45) hue-rotate(18deg)', fx: { brightness: -0.02, contrast: 1.28, saturation: 1.42, temperature: -0.26, tint: 0.32, exposure: 0.04, highlights: 0.12, shadows: -0.06, fade: 0, vignette: 0.38 } },
  { id: 'coolIce', cat: 'neon', categoryLabel: 'Neon', label: 'Arctic Blue', css: 'contrast(1.16) saturate(1.12) hue-rotate(165deg)', fx: { brightness: 0.02, contrast: 1.16, saturation: 1.06, temperature: -0.45, tint: 0.08, exposure: 0.02, highlights: 0.06, shadows: 0.04, fade: 0.06, vignette: 0.22 } }
];

export const VIDEO_EFFECT_PRESETS = [
  { id: 'none', cat: 'all', categoryLabel: 'Basic', shaderId: 0, label: 'None', badge: 'OFF', css: 'none', accent: '#8b98b0' },
  { id: 'glitch', cat: 'trending', categoryLabel: 'Trending', isPro: true, shaderId: 1, label: 'Glitch', badge: 'DIGITAL', css: 'contrast(1.3) hue-rotate(12deg)', accent: '#a3ff12' },
  { id: 'rgbSplit', cat: 'trending', categoryLabel: 'Trending', isPro: true, shaderId: 2, label: 'RGB Split', badge: 'CHROMA', css: 'saturate(1.45) contrast(1.15)', accent: '#ff4081' },
  { id: 'shakeCam', cat: 'trending', categoryLabel: 'Trending', shaderId: 4, label: 'Shake', badge: 'CAM', css: 'contrast(1.08)', accent: '#ff5252' },
  { id: 'flashPulse', cat: 'trending', categoryLabel: 'Trending', shaderId: 5, label: 'Flash Pulse', badge: 'BEAT', css: 'brightness(1.35) contrast(1.18)', accent: '#ffd740' },
  { id: 'zoomBlur', cat: 'trending', categoryLabel: 'Trending', isPro: true, shaderId: 13, label: 'Zoom Blur', badge: 'ACTION', css: 'contrast(1.15) saturate(1.2)', accent: '#a3ff12' },
  { id: 'mirrorGrid', cat: 'trending', categoryLabel: 'Trending', isPro: true, shaderId: 10, label: 'Split Clone', badge: '2x2', css: 'contrast(1.12)', accent: '#69f0ae' },
  { id: 'strobeBlack', cat: 'trending', categoryLabel: 'Trending', isPro: true, shaderId: 16, label: 'Black Flash', badge: 'STROBE', css: 'brightness(0.72) contrast(1.4)', accent: '#ffab40' },
  { id: 'vhsRetro', cat: 'retro', categoryLabel: 'Retro', shaderId: 3, label: 'VHS Retro', badge: '90s', css: 'sepia(0.28) contrast(1.1)', accent: '#ffab40' },
  { id: 'filmGrain', cat: 'retro', categoryLabel: 'Retro', shaderId: 6, label: 'Film Grain', badge: '35MM', css: 'contrast(1.12) saturate(0.9)', accent: '#d7ccc8' },
  { id: 'crtScan', cat: 'retro', categoryLabel: 'Retro', isPro: true, shaderId: 14, label: 'CRT TV', badge: 'TUBE', css: 'contrast(1.22) saturate(1.15)', accent: '#a3ff12' },
  { id: 'halftone', cat: 'retro', categoryLabel: 'Retro', isPro: true, shaderId: 15, label: 'Comic Dots', badge: 'POP', css: 'contrast(1.38) saturate(1.25)', accent: '#ffd740' },
  { id: 'nightVision', cat: 'lens', categoryLabel: 'Optic', shaderId: 7, label: 'Night Vision', badge: 'NVG', css: 'hue-rotate(85deg) saturate(1.8) contrast(1.25)', accent: '#69f0ae' },
  { id: 'dreamGlow', cat: 'lens', categoryLabel: 'Optic', isPro: true, shaderId: 8, label: 'Dream Glow', badge: 'BLOOM', css: 'blur(0.8px) brightness(1.16) saturate(1.2)', accent: '#b388ff' },
  { id: 'pixelate', cat: 'lens', categoryLabel: 'Optic', shaderId: 9, label: 'Mosaic', badge: '8-BIT', css: 'contrast(1.1)', accent: '#ff8a65' },
  { id: 'edgeNeon', cat: 'lens', categoryLabel: 'Optic', isPro: true, shaderId: 11, label: 'Neon Edge', badge: 'GLOW', css: 'invert(0.15) hue-rotate(180deg) contrast(1.5)', accent: '#a3ff12' },
  { id: 'fisheye', cat: 'lens', categoryLabel: 'Optic', isPro: true, shaderId: 12, label: 'Fisheye', badge: '180°', css: 'contrast(1.1)', accent: '#7c4dff' }
];

export const MASK_PRESETS = [
  { id: 'none', categoryLabel: 'Mask', shaderType: 0, label: 'None', icon: 'bi-slash-circle' },
  { id: 'split', categoryLabel: 'Linear', shaderType: 3, label: 'Split', icon: 'bi-layout-split' },
  { id: 'filmstrip', categoryLabel: 'Cinema', isPro: true, shaderType: 4, label: 'Filmstrip', icon: 'bi-distribute-vertical' },
  { id: 'circle', categoryLabel: 'Shape', shaderType: 2, label: 'Circle', icon: 'bi-circle' },
  { id: 'rect', categoryLabel: 'Shape', shaderType: 1, label: 'Rectangle', icon: 'bi-square' },
  { id: 'heart', categoryLabel: 'Shape', isPro: true, shaderType: 5, label: 'Heart', icon: 'bi-heart' },
  { id: 'star', categoryLabel: 'Shape', isPro: true, shaderType: 6, label: 'Star', icon: 'bi-star' }
];

export const PIP_LAYOUT_PRESETS = [
  { id: 'full', label: 'Reset Full', x: 0, y: 0, scale: 1, crop: { left: 0, right: 0, top: 0, bottom: 0 } },
  { id: 'pipTR', label: 'PIP Top-R', xNorm: 0.28, yNorm: -0.28, scale: 0.38 },
  { id: 'pipBR', label: 'PIP Bot-R', xNorm: 0.28, yNorm: 0.28, scale: 0.38 },
  { id: 'pipTL', label: 'PIP Top-L', xNorm: -0.28, yNorm: -0.28, scale: 0.38 },
  { id: 'pipBL', label: 'PIP Bot-L', xNorm: -0.28, yNorm: 0.28, scale: 0.38 },
  { id: 'splitTop', label: 'Split Top', xNorm: 0, yNorm: -0.25, scale: 0.92, mask: { type: 'filmstrip', scaleY: 0.5, scaleX: 1, offsetX: 0, offsetY: 0, feather: 0.01, rotation: 0, invert: false } },
  { id: 'splitBot', label: 'Split Bot', xNorm: 0, yNorm: 0.25, scale: 0.92, mask: { type: 'filmstrip', scaleY: 0.5, scaleX: 1, offsetX: 0, offsetY: 0, feather: 0.01, rotation: 0, invert: false } }
];

export const HSL_CHANNELS = [
  { idx: 0, id: 'red', label: 'Red', color: '#ff3b30' },
  { idx: 1, id: 'orange', label: 'Orange', color: '#ff9500' },
  { idx: 2, id: 'yellow', label: 'Yellow', color: '#ffcc00' },
  { idx: 3, id: 'green', label: 'Green', color: '#34c759' },
  { idx: 4, id: 'cyan', label: 'Cyan', color: '#32ade6' },
  { idx: 5, id: 'blue', label: 'Blue', color: '#007aff' },
  { idx: 6, id: 'purple', label: 'Purple', color: '#af52de' },
  { idx: 7, id: 'magenta', label: 'Magenta', color: '#ff2d55' }
];

export const CAMERA_MOTION_PRESETS = [
  { id: 'dollyIn', label: 'Dolly Push-In', icon: 'bi-zoom-in' },
  { id: 'kenBurns', label: 'Ken Burns Pan', icon: 'bi-arrows-angle-expand' },
  { id: 'orbit360', label: '3D Orbit Arc', icon: 'bi-globe2' },
  { id: 'handheld', label: 'Handheld Drift', icon: 'bi-camera-video' },
  { id: 'flip3D', label: '3D Card Flip', icon: 'bi-box' }
];

export const AUTO_EDIT_TEMPLATES = [
  { id: 'flashBeat', label: 'Flash Beat Reels', desc: 'Fast beat cuts + zoom punch + Flash Pulse VFX', badge: 'REELS', accent: '#a3ff12' },
  { id: 'carousel3D', label: '3D Photo Carousel', desc: '3D Camera Orbit + Cinema filter + Dissolve', badge: '3D', accent: '#7c4dff' },
  { id: 'vlogSplit', label: 'Vlog Travel Cut', desc: 'Warm Sunset + Hero Speed Curve + Title Intro', badge: 'VLOG', accent: '#ffab40' }
];

export const TRANSITION_CATEGORIES = [
  { id: 'all', label: 'All' },
  { id: 'basic', label: 'Basic' },
  { id: 'slide', label: 'Slide & Wipe' },
  { id: 'camera', label: 'Camera / Zoom' },
  { id: 'light', label: 'Light & FX' }
];

export const TRANSITION_PRESETS = [
  { id: 'none', cat: 'basic', categoryLabel: 'Basic', label: 'None', icon: 'bi-slash-circle', animClass: 'mf-tr-none', badge: '' },
  { id: 'crossfade', cat: 'basic', categoryLabel: 'Basic', label: 'Dissolve', icon: 'bi-intersect', animClass: 'mf-tr-dissolve', badge: 'MIX' },
  { id: 'fadeBlack', cat: 'basic', categoryLabel: 'Basic', label: 'Fade Black', icon: 'bi-moon-fill', animClass: 'mf-tr-fade-black', badge: 'FADE' },
  { id: 'mixBlur', cat: 'basic', categoryLabel: 'Basic', isPro: true, label: 'Blur Mix', icon: 'bi-droplet-half', animClass: 'mf-tr-blur', badge: 'BLUR' },
  { id: 'flashWhite', cat: 'light', categoryLabel: 'Light', label: 'Flash White', icon: 'bi-brightness-high-fill', animClass: 'mf-tr-flash', badge: 'FLASH' },
  { id: 'glitchCut', cat: 'light', categoryLabel: 'Light FX', isPro: true, label: 'Glitch Cut', icon: 'bi-lightning-charge-fill', animClass: 'mf-tr-glitch', badge: 'FX' },
  { id: 'slideLeft', cat: 'slide', categoryLabel: 'Slide', label: 'Slide Left', icon: 'bi-arrow-left-square', animClass: 'mf-tr-slide-l', badge: '' },
  { id: 'slideRight', cat: 'slide', categoryLabel: 'Slide', label: 'Slide Right', icon: 'bi-arrow-right-square', animClass: 'mf-tr-slide-r', badge: '' },
  { id: 'slideUp', cat: 'slide', categoryLabel: 'Slide', label: 'Slide Up', icon: 'bi-arrow-up-square', animClass: 'mf-tr-slide-u', badge: '' },
  { id: 'slideDown', cat: 'slide', categoryLabel: 'Slide', label: 'Slide Down', icon: 'bi-arrow-down-square', animClass: 'mf-tr-slide-d', badge: '' },
  { id: 'wipeRight', cat: 'slide', categoryLabel: 'Wipe', label: 'Wipe Right', icon: 'bi-arrow-bar-right', animClass: 'mf-tr-wipe-r', badge: '' },
  { id: 'wipeLeft', cat: 'slide', categoryLabel: 'Wipe', label: 'Wipe Left', icon: 'bi-arrow-bar-left', animClass: 'mf-tr-wipe-l', badge: '' },
  { id: 'wipeUp', cat: 'slide', categoryLabel: 'Wipe', label: 'Wipe Up', icon: 'bi-arrow-bar-up', animClass: 'mf-tr-wipe-u', badge: '' },
  { id: 'wipeDown', cat: 'slide', categoryLabel: 'Wipe', label: 'Wipe Down', icon: 'bi-arrow-bar-down', animClass: 'mf-tr-wipe-d', badge: '' },
  { id: 'circleIris', cat: 'camera', categoryLabel: 'Camera', isPro: true, label: 'Circle Iris', icon: 'bi-record-circle', animClass: 'mf-tr-iris', badge: 'IRIS' },
  { id: 'zoomIn', cat: 'camera', categoryLabel: 'Camera', label: 'Zoom In', icon: 'bi-zoom-in', animClass: 'mf-tr-zoom-in', badge: 'ZOOM' },
  { id: 'zoomOut', cat: 'camera', categoryLabel: 'Camera', label: 'Zoom Out', icon: 'bi-zoom-out', animClass: 'mf-tr-zoom-out', badge: 'ZOOM' },
  { id: 'spinIn', cat: 'camera', categoryLabel: 'Camera', isPro: true, label: 'Spin Cut', icon: 'bi-arrow-clockwise', animClass: 'mf-tr-spin', badge: 'SPIN' }
];

export const STICKER_PACK = [
  { id: 'fire', cat: 'emoji', categoryLabel: 'Emoji', label: 'Hot', emoji: '🔥', sub: 'TRENDING', color: '#FF6D00' },
  { id: 'bolt', cat: 'emoji', categoryLabel: 'Emoji', label: 'Energy', emoji: '⚡', sub: 'FAST', color: '#FFD600' },
  { id: 'heart', cat: 'social', categoryLabel: 'Social', label: 'Like', emoji: '❤️', sub: 'LOVE', color: '#FF1744' },
  { id: 'star', cat: 'emoji', categoryLabel: 'Highlight', label: 'Top', emoji: '⭐', sub: 'VIP', color: '#FFC400' },
  { id: 'arrow', cat: 'overlay', categoryLabel: 'Pointer', label: 'Point', emoji: '👉', sub: 'LOOK', color: '#A3FF12' },
  { id: 'pin', cat: 'social', categoryLabel: 'Travel', label: 'Loc', emoji: '📍', sub: 'SPOT', color: '#FF5252' },
  { id: 'rec', cat: 'overlay', categoryLabel: 'Overlay', isPro: true, label: 'REC', emoji: '🔴', sub: 'REC', color: '#FF1744', badge: 'REC' },
  { id: 'live', cat: 'overlay', categoryLabel: 'Overlay', label: 'LIVE', emoji: '📡', sub: 'LIVE', color: '#EF4444', badge: 'LIVE' },
  { id: 'new_badge', cat: 'badge', categoryLabel: 'Badge', label: 'NEW', emoji: '🆕', sub: 'NEW', color: '#22C55E', badge: 'NEW' },
  { id: 'hot_badge', cat: 'badge', categoryLabel: 'Badge', label: 'HOT', emoji: '🔥', sub: 'HOT', color: '#F97316', badge: 'HOT' },
  { id: 'crown', cat: 'badge', categoryLabel: 'VIP', isPro: true, label: 'King', emoji: '👑', sub: 'PRO', color: '#FFD740' },
  { id: 'boom', cat: 'overlay', categoryLabel: 'Comic', isPro: true, label: 'Boom', emoji: '💥', sub: 'POW', color: '#FF9100' },
  { id: 'check', cat: 'badge', categoryLabel: 'Badge', label: 'Verified', emoji: '✅', sub: 'OK', color: '#00E676' },
  { id: 'music', cat: 'social', categoryLabel: 'Music', label: 'Vibe', emoji: '🎵', sub: 'BEAT', color: '#D500F9' },
  { id: 'sparkle', cat: 'overlay', categoryLabel: 'FX', isPro: true, label: 'Magic', emoji: '✨', sub: 'FX', color: '#BEFF52' },
  { id: 'camera', cat: 'overlay', categoryLabel: 'Creator', label: 'Snap', emoji: '📸', sub: 'SHOT', color: '#38BDF8' },
  { id: 'trophy', cat: 'badge', categoryLabel: 'Award', label: 'Win', emoji: '🏆', sub: 'TOP', color: '#FACC15' },
  { id: 'hundred', cat: 'social', categoryLabel: 'Reaction', label: '100%', emoji: '💯', sub: 'REAL', color: '#F43F5E' },
  { id: 'clap', cat: 'social', categoryLabel: 'Reaction', label: 'Clap', emoji: '👏', sub: 'GG', color: '#FBBF24' },
  { id: 'rocket', cat: 'emoji', categoryLabel: 'Boost', label: 'Launch', emoji: '🚀', sub: 'UP', color: '#60A5FA' }
];

function drawSafeRoundRect(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export function renderStickerPngDataUrl(sticker) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  if (sticker.badge) {
    ctx.fillStyle = 'rgba(11, 14, 20, 0.9)';
    ctx.strokeStyle = sticker.color || '#FF1744';
    ctx.lineWidth = 8;
    drawSafeRoundRect(ctx, 16, 66, size - 32, size - 132, 28);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = sticker.color || '#FF1744';
    ctx.beginPath();
    ctx.arc(54, size / 2, 14, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    const fontSize = sticker.badge.length >= 4 ? 46 : 56;
    ctx.font = `900 ${fontSize}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(sticker.badge, size / 2 + 18, size / 2 + 2);
  } else {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = sticker.color || 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 18;
    ctx.font = '150px system-ui, Apple Color Emoji, Segoe UI Emoji, Noto Color Emoji, sans-serif';
    ctx.fillText(sticker.emoji, size / 2, size / 2 + 8);
  }
  return c.toDataURL('image/png');
}

export const SFX_PACK = [
  { id: 'whoosh', cat: 'trans', label: 'Whoosh', durMs: 550, icon: 'bi-wind', color: '#a3ff12' },
  { id: 'fastSwipe', cat: 'trans', label: 'Fast Swipe', durMs: 320, icon: 'bi-fast-forward-fill', color: '#beff52' },
  { id: 'riser', cat: 'trans', label: 'Sweep Riser', durMs: 1100, icon: 'bi-graph-up-arrow', color: '#b388ff' },
  { id: 'glitchZap', cat: 'trans', label: 'Glitch Zap', durMs: 360, icon: 'bi-lightning-charge-fill', color: '#a3ff12' },
  { id: 'pop', cat: 'ui', label: 'Bubble Pop', durMs: 180, icon: 'bi-circle-fill', color: '#ff4081' },
  { id: 'click', cat: 'ui', label: 'Crisp Click', durMs: 90, icon: 'bi-mouse2-fill', color: '#eef2f8' },
  { id: 'ding', cat: 'ui', label: 'Bell Ding', durMs: 700, icon: 'bi-bell-fill', color: '#69f0ae' },
  { id: 'chime', cat: 'ui', label: 'Spark Chime', durMs: 850, icon: 'bi-stars', color: '#beff52' },
  { id: 'boom', cat: 'impact', label: 'Bass Boom', durMs: 900, icon: 'bi-soundwave', color: '#ff5252' },
  { id: 'subDrop', cat: 'impact', label: '808 Drop', durMs: 800, icon: 'bi-arrow-down-circle-fill', color: '#ff4081' },
  { id: 'snare', cat: 'impact', label: 'Punch Hit', durMs: 260, icon: 'bi-disc-fill', color: '#ffab40' },
  { id: 'clap', cat: 'impact', label: 'Crowd Clap', durMs: 340, icon: 'bi-hand-thumbs-up-fill', color: '#69f0ae' },
  { id: 'shutter', cat: 'retro', label: 'Camera Snap', durMs: 220, icon: 'bi-camera-fill', color: '#ffd740' },
  { id: 'coin', cat: 'retro', label: '8-Bit Coin', durMs: 380, icon: 'bi-coin', color: '#ffd740' },
  { id: 'laser', cat: 'retro', label: 'Retro Laser', durMs: 420, icon: 'bi-broadcast', color: '#b388ff' },
  { id: 'beepError', cat: 'retro', label: 'Censor Beep', durMs: 500, icon: 'bi-exclamation-triangle-fill', color: '#ff5252' }
];

export function synthesizeSfxWavDataUrl(sfxId) {
  const sampleRate = 22050;
  const spec = SFX_PACK.find((s) => s.id === sfxId) || SFX_PACK[0];
  const numSamples = Math.max(1024, Math.round((spec.durMs / 1000) * sampleRate));
  const pcm = new Int16Array(numSamples);

  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  let lpState = 0;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const p = i / numSamples;
    let sample = 0;

    if (sfxId === 'whoosh') {
      const env = Math.sin(Math.PI * p);
      const cutoff = 0.04 + 0.25 * Math.sin(Math.PI * p);
      lpState += (rand() - lpState) * cutoff;
      sample = lpState * env * 0.9;
    } else if (sfxId === 'fastSwipe') {
      const env = Math.pow(Math.sin(Math.PI * p), 0.7);
      const cutoff = 0.12 + 0.45 * (1 - p);
      lpState += (rand() - lpState) * cutoff;
      sample = (lpState * 0.7 + Math.sin(2 * Math.PI * (340 - 220 * p) * t) * 0.35) * env;
    } else if (sfxId === 'glitchZap') {
      const env = Math.pow(1 - p, 1.3);
      const stepFreq = 180 + (Math.floor(p * 12) % 3) * 390;
      sample = (Math.sign(Math.sin(2 * Math.PI * stepFreq * t)) * 0.5 + rand() * 0.35) * env;
    } else if (sfxId === 'pop') {
      const freq = 260 + (1 - p) * 620;
      const env = Math.pow(1 - p, 2.2);
      sample = Math.sin(2 * Math.PI * freq * t) * env * 0.85;
    } else if (sfxId === 'click') {
      const env = Math.exp(-t * 95);
      sample = (Math.sin(2 * Math.PI * 1950 * t) * 0.65 + rand() * 0.45) * env;
    } else if (sfxId === 'boom') {
      const freq = 140 * Math.pow(0.28, p) + 36;
      const env = Math.pow(1 - p, 1.5);
      sample = (Math.sin(2 * Math.PI * freq * t) * 0.85 + rand() * 0.15 * Math.pow(1 - p, 4)) * env;
    } else if (sfxId === 'subDrop') {
      const freq = 95 * Math.pow(0.42, p) + 28;
      const env = Math.min(1, p * 18) * Math.pow(1 - p, 1.2);
      sample = Math.sin(2 * Math.PI * freq * t) * env * 0.92;
    } else if (sfxId === 'snare') {
      const toneEnv = Math.exp(-t * 28);
      const noiseEnv = Math.exp(-t * 18);
      sample = Math.sin(2 * Math.PI * 185 * t) * toneEnv * 0.65 + rand() * noiseEnv * 0.65;
    } else if (sfxId === 'clap') {
      const b = ((i % 420) < 160 && p < 0.25) ? 0.9 : Math.exp(-t * 14);
      sample = rand() * b * 0.82;
    } else if (sfxId === 'shutter') {
      const burst1 = p < 0.18 ? Math.sin(Math.PI * (p / 0.18)) : 0;
      const burst2 = p > 0.35 && p < 0.55 ? Math.sin(Math.PI * ((p - 0.35) / 0.2)) : 0;
      sample = rand() * (burst1 + burst2 * 0.8) * 0.85;
    } else if (sfxId === 'ding') {
      const env = Math.exp(-t * 6.5);
      sample = (Math.sin(2 * Math.PI * 1046.5 * t) * 0.65 + Math.sin(2 * Math.PI * 2093 * t) * 0.25) * env;
    } else if (sfxId === 'chime') {
      const env = Math.exp(-t * 4.5);
      sample = (Math.sin(2 * Math.PI * 880 * t) * 0.35 + Math.sin(2 * Math.PI * 1318.5 * t) * 0.35 + Math.sin(2 * Math.PI * 1760 * t) * 0.25) * env;
    } else if (sfxId === 'coin') {
      const freq = p < 0.26 ? 987.77 : 1318.51;
      const env = Math.exp(-t * 5.8);
      sample = Math.sign(Math.sin(2 * Math.PI * freq * t)) * env * 0.45;
    } else if (sfxId === 'laser') {
      const freq = 1400 * Math.pow(0.16, p);
      const env = Math.pow(1 - p, 1.1);
      sample = Math.sin(2 * Math.PI * freq * t) * env * 0.78;
    } else if (sfxId === 'beepError') {
      const env = p < 0.04 ? p / 0.04 : p > 0.94 ? (1 - p) / 0.06 : 1;
      sample = Math.sin(2 * Math.PI * 1000 * t) * env * 0.55;
    } else {
      // riser
      const freq = 180 + Math.pow(p, 1.8) * 1200;
      const env = Math.min(1, p * 1.4) * (p > 0.92 ? (1 - p) / 0.08 : 1);
      sample = (Math.sin(2 * Math.PI * freq * t) * 0.55 + rand() * 0.25) * env * 0.75;
    }

    const clamped = Math.max(-1, Math.min(1, sample));
    pcm[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
  }

  const dataByteLen = pcm.length * 2;
  const buf = new ArrayBuffer(44 + dataByteLen);
  const view = new DataView(buf);
  const writeStr = (off, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLen, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataByteLen, true);

  const bytes = new Uint8Array(buf);
  bytes.set(new Uint8Array(pcm.buffer), 44);
  let bin = '';
  const chunk = 4096;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return `data:audio/wav;base64,${btoa(bin)}`;
}

/**
 * Parses either standard .SRT subtitle blocks (00:00:01,500 --> 00:00:04,000)
 * or plain newline-separated lyrics into timed frame cue segments.
 */
export function parseSrtOrLyrics(rawText, fps = 30, baseStartFrame = 0, secPerLine = 2.0) {
  const clean = String(rawText || '').replace(/\r\n/g, '\n').trim();
  if (!clean) return [];
  const safeFps = Math.max(1, fps || 30);

  const timeToSec = (tc) => {
    const m = tc.match(/(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/);
    if (!m) return 0;
    const ms = m[4].padEnd(3, '0').slice(0, 3);
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(ms) / 1000;
  };

  const srtBlocks = clean.split(/\n{2,}/);
  const parsedSrt = [];
  for (const blk of srtBlocks) {
    const lines = blk.split('\n').map((l) => l.trim()).filter(Boolean);
    const arrowIdx = lines.findIndex((l) => l.includes('-->'));
    if (arrowIdx >= 0) {
      const [left, right] = lines[arrowIdx].split('-->').map((s) => s.trim());
      const startSec = timeToSec(left);
      const endSec = Math.max(startSec + 0.35, timeToSec(right));
      const text = lines.slice(arrowIdx + 1).join('\n').replace(/<[^>]+>/g, '').trim();
      if (text) {
        parsedSrt.push({
          startFrame: Math.max(0, Math.round(startSec * safeFps)),
          endFrame: Math.max(15, Math.round(endSec * safeFps)),
          text
        });
      }
    }
  }
  if (parsedSrt.length > 0) return parsedSrt;

  // Fallback: split plain lyric lines evenly starting from baseStartFrame
  const stepFrames = Math.max(15, Math.round((secPerLine || 2.0) * safeFps));
  const rawLines = clean.split('\n').map((l) => l.trim()).filter(Boolean);
  return rawLines.map((line, idx) => {
    const startFrame = Math.max(0, Math.round(baseStartFrame) + idx * stepFrames);
    return {
      startFrame,
      endFrame: startFrame + stepFrames,
      text: line
    };
  });
}
