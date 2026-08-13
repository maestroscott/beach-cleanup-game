'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import confetti from 'canvas-confetti';

// ===== Types =====

interface TrashType {
  key: string;
  label: string;
  points: number;
  idleAnimation: string;
  collectAnimation: string;
  fact: string;
  zone: 'sand' | 'shoreline' | 'both';
}

interface TrashItem {
  id: number;
  typeKey: string;
  x: number;
  y: number;
  baseY: number;
  rotation: number;
  zIndex: number;
  zone: 'sand' | 'shoreline' | 'water';
  floating: boolean;
  driftSpeed: number;
  phase: number;
}

interface Seagull {
  id: number;
  x: number;
  baseY: number;
  y: number;
  dir: 1 | -1;
  speed: number;
  phase: number;
}

type RescueKind = 'gull' | 'seal' | 'turtle';

interface Rescue {
  id: number;
  kind: RescueKind;
  x: number;
  y: number;
  saved: boolean;
}

type WhaleKind = 'humpback' | 'blue' | 'whalemina';

interface WhaleSighting {
  kind: WhaleKind;
  x: number;
  until: number;
}

interface RippleEffect {
  id: number;
  x: number;
  y: number;
}

interface SandParticle {
  id: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
}

interface LevelConfig {
  trash: number;
  waterFrac: number;
  drift: number;
  seagulls: number;
  rescues: RescueKind[];
  tide?: boolean;
  name: string;
}

type NearTarget =
  | { type: 'trash'; id: number }
  | { type: 'bucket' }
  | { type: 'can' }
  | { type: 'rescue'; id: number }
  | null;

// ===== Constants =====

const ZONES = {
  sky:       { topMin: 0,  topMax: 25 },
  water:     { topMin: 25, topMax: 45 },
  shoreline: { topMin: 45, topMax: 55 },
  sand:      { topMin: 55, topMax: 88 },
};

const SWIM_LINE = 47;      // above this y%, the player is swimming
const PICK_RADIUS = 8;     // how close you must be to grab (in scene height units)
const STEAL_RADIUS = 6;
const BUCKET_CAPACITY = 5; // Take 5!
const RESCUE_POINTS = 25;
const SCOUT_DELAY_MS = 4000;
const SCOUT_RUN_MS = 12000;

const LEVELS: LevelConfig[] = [
  { trash: 6,  waterFrac: 0.15, drift: 0,   seagulls: 0, rescues: [],                        name: 'Sandy Start' },
  { trash: 8,  waterFrac: 0.30, drift: 0.6, seagulls: 0, rescues: ['turtle'],                name: 'Wading In' },
  { trash: 10, waterFrac: 0.40, drift: 1.2, seagulls: 1, rescues: ['gull', 'seal'],          name: 'Gull Trouble' },
  { trash: 12, waterFrac: 0.50, drift: 1.8, seagulls: 2, rescues: ['gull', 'turtle'],        name: 'Rough Waters' },
  { trash: 14, waterFrac: 0.60, drift: 2.6, seagulls: 3, rescues: ['gull', 'seal', 'turtle'], tide: true, name: 'Storm Surge' },
];

const RESCUE_TOASTS: Record<RescueKind, string> = {
  gull:   '+25 — You freed the seagull from the six-pack ring! Cut rings before you recycle them.',
  seal:   '+25 — You saved the seal! Seals rest on Rockaway beaches — keep their beach trash-free.',
  turtle: '+25 — You saved the sea turtle! Floating plastic bags look like jellyfish to turtles.',
};

const WHALE_LABELS: Record<WhaleKind, string> = {
  humpback:  '🐋 A humpback whale!',
  blue:      '🐳 A blue whale!',
  whalemina: '🎉 It’s Whale-a-mina, Rockaway’s own mosaic whale!',
};

// One scout cameo per level, with a randomized Troop 4434 scout each time.
const LEVEL_FACTS = [
  'Did you know? 80% of ocean trash starts on land — beach cleanups really matter!',
  'Plastic never disappears — it breaks into tiny microplastics that fish (and we!) can swallow.',
  'Catch a wave and Take 5! Clean water is for surfers AND sea creatures!',
  'Seals visit Rockaway Beach! They don’t leave trash in your home — don’t leave yours in theirs!',
  'TAKE 5! Every time you leave the beach, take 5 pieces of trash with you. Rockaway thanks you!',
];

type Uniform = 'daisy' | 'brownie' | 'junior' | 'leader';

// Real Troop 4434 heads (public/scouts/headN.png) on cartoon uniform bodies.
const SCOUT_HEADS: { src: string; uniform: Uniform }[] = [
  { src: '/scouts/head1.png',  uniform: 'daisy' },
  { src: '/scouts/head2.png',  uniform: 'brownie' },
  { src: '/scouts/head3.png',  uniform: 'daisy' },
  { src: '/scouts/head4.png',  uniform: 'leader' },
  { src: '/scouts/head5.png',  uniform: 'junior' },
  { src: '/scouts/head6.png',  uniform: 'junior' },
  { src: '/scouts/head7.png',  uniform: 'junior' },
  { src: '/scouts/head8.png',  uniform: 'junior' },
  { src: '/scouts/head9.png',  uniform: 'junior' },
  { src: '/scouts/head10.png', uniform: 'junior' },
];
const LEADER_INDEX = 3;

const TRASH_CATALOG: TrashType[] = [
  {
    key: 'plastic-bottle',
    label: 'Plastic Bottle',
    points: 10,
    idleAnimation: 'anim-wobble',
    collectAnimation: 'collect-shrink',
    fact: 'Plastic bottles take 450 years to decompose.',
    zone: 'both',
  },
  {
    key: 'aluminum-can',
    label: 'Aluminum Can',
    points: 10,
    idleAnimation: 'anim-rock',
    collectAnimation: 'collect-shrink',
    fact: 'Aluminum cans take 200 years to break down in a landfill.',
    zone: 'sand',
  },
  {
    key: 'plastic-bag',
    label: 'Plastic Bag',
    points: 15,
    idleAnimation: 'anim-flutter',
    collectAnimation: 'collect-crumple',
    fact: 'Over 1 trillion plastic bags are used worldwide every year.',
    zone: 'both',
  },
  {
    key: 'straw',
    label: 'Straw',
    points: 5,
    idleAnimation: 'anim-rock-slow',
    collectAnimation: 'collect-shrink',
    fact: 'Americans use 500 million straws every single day.',
    zone: 'sand',
  },
  {
    key: 'coffee-cup',
    label: 'Coffee Cup',
    points: 10,
    idleAnimation: 'anim-wobble',
    collectAnimation: 'collect-shrink',
    fact: 'Most coffee cups are lined with plastic and cannot be recycled.',
    zone: 'sand',
  },
  {
    key: 'cigarette-butt',
    label: 'Cigarette Butt',
    points: 5,
    idleAnimation: 'anim-smolder',
    collectAnimation: 'collect-shrink',
    fact: 'Cigarette butts are the #1 most littered item on Earth.',
    zone: 'sand',
  },
  {
    key: 'fishing-line',
    label: 'Fishing Line',
    points: 20,
    idleAnimation: 'anim-drift',
    collectAnimation: 'collect-splash',
    fact: 'Fishing line takes 600 years to decompose and traps marine life.',
    zone: 'shoreline',
  },
  {
    key: 'six-pack-ring',
    label: 'Six-Pack Ring',
    points: 20,
    idleAnimation: 'anim-drift',
    collectAnimation: 'collect-splash',
    fact: 'Six-pack rings can strangle sea turtles and birds.',
    zone: 'both',
  },
  {
    key: 'food-wrapper',
    label: 'Food Wrapper',
    points: 5,
    idleAnimation: 'anim-flutter',
    collectAnimation: 'collect-crumple',
    fact: 'Food wrappers are the 2nd most common beach litter.',
    zone: 'sand',
  },
  {
    key: 'glass-bottle',
    label: 'Glass Bottle',
    points: 15,
    idleAnimation: 'anim-rock-slow',
    collectAnimation: 'collect-shrink',
    fact: 'Glass takes over 1 million years to decompose naturally.',
    zone: 'sand',
  },
  {
    key: 'flip-flop',
    label: 'Flip Flop',
    points: 10,
    idleAnimation: 'anim-wobble',
    collectAnimation: 'collect-splash',
    fact: 'Millions of lost flip-flops wash ashore on beaches globally.',
    zone: 'shoreline',
  },
  {
    key: 'bottle-cap',
    label: 'Bottle Cap',
    points: 5,
    idleAnimation: 'anim-spin-slow',
    collectAnimation: 'collect-shrink',
    fact: 'Bottle caps are one of the top 5 items found during beach cleanups.',
    zone: 'sand',
  },
  {
    key: 'chip-bag',
    label: 'Chip Bag',
    points: 10,
    idleAnimation: 'anim-flutter',
    collectAnimation: 'collect-crumple',
    fact: 'Chip bags are made of mixed materials and rarely get recycled.',
    zone: 'sand',
  },
  {
    key: 'water-bottle',
    label: 'Water Bottle',
    points: 10,
    idleAnimation: 'anim-bob',
    collectAnimation: 'collect-splash',
    fact: 'Only 1 in 5 plastic water bottles is actually recycled.',
    zone: 'shoreline',
  },
  {
    key: 'plastic-fork',
    label: 'Plastic Fork',
    points: 5,
    idleAnimation: 'anim-rock',
    collectAnimation: 'collect-shrink',
    fact: 'Plastic cutlery is used for minutes but lasts for centuries.',
    zone: 'sand',
  },
];

// ===== Trash Renderers =====

function TrashRenderer({ typeKey }: { typeKey: string }) {
  switch (typeKey) {
    case 'plastic-bottle':
      return (
        <div className="relative w-8 h-12">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-2.5 h-2 bg-sky-200 rounded-t-sm border border-sky-400/60" />
          <div className="absolute top-2 w-full h-10 bg-sky-300/70 rounded-b-lg rounded-t-sm border border-sky-400/50">
            <div className="absolute top-2 left-0.5 right-0.5 h-3 bg-sky-100/40 rounded-sm" />
          </div>
        </div>
      );
    case 'aluminum-can':
      return (
        <div className="w-7 h-10 bg-gradient-to-b from-red-300 to-red-500 rounded-lg border border-red-600/50 relative">
          <div className="absolute top-0 left-0 right-0 h-2 bg-gray-300 rounded-t-lg border-b border-gray-400/50" />
          <div className="absolute top-3 left-1 right-1 h-2 bg-white/20 rounded-sm" />
        </div>
      );
    case 'plastic-bag':
      return (
        <div className="w-11 h-9 bg-white/70 rounded-lg border border-gray-300/60 relative overflow-hidden">
          <div className="absolute top-0 left-2 w-2 h-3 bg-white/0 border-l border-r border-gray-300/40" />
          <div className="absolute top-0 right-2 w-2 h-3 bg-white/0 border-l border-r border-gray-300/40" />
          <div className="absolute bottom-1 left-1 w-3 h-1.5 bg-gray-200/50 rounded-full" />
        </div>
      );
    case 'straw':
      return (
        <div className="relative w-3 h-11">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-1.5 h-full bg-gradient-to-b from-red-400 via-white to-red-400 rounded-full" />
          <div className="absolute top-0 left-0 w-2.5 h-3 bg-red-400/80 rounded-t-full" style={{ transform: 'rotate(-15deg)' }} />
        </div>
      );
    case 'coffee-cup':
      return (
        <div className="relative w-8 h-10">
          <div className="w-full h-full bg-white rounded-b-lg border border-gray-300 relative">
            <div className="absolute top-0 left-0 right-0 h-2 bg-amber-800 rounded-t-sm" />
            <div className="absolute top-3 left-1 right-1 h-3 bg-green-700/30 rounded-sm flex items-center justify-center">
              <div className="w-2 h-2 rounded-full border border-green-700/40" />
            </div>
          </div>
          <div className="absolute top-2 -right-1.5 w-2.5 h-4 border-2 border-gray-300 rounded-r-full bg-transparent" />
        </div>
      );
    case 'cigarette-butt':
      return (
        <div className="flex items-center h-3">
          <div className="w-5 h-2.5 bg-white rounded-l-sm border border-gray-300">
            <div className="w-full h-full bg-[repeating-linear-gradient(90deg,transparent,transparent_2px,#e5e5e5_2px,#e5e5e5_3px)]" />
          </div>
          <div className="w-2 h-2.5 bg-gradient-to-r from-orange-300 to-orange-500 rounded-r-sm" />
        </div>
      );
    case 'fishing-line':
      return (
        <div className="w-14 h-4 relative">
          <div className="absolute inset-0 border-b-2 border-gray-400/60" style={{ borderRadius: '0 0 50% 50%' }} />
          <div className="absolute right-0 top-0 w-2 h-2 bg-gray-500 rounded-full" />
          <div className="absolute right-0 top-1.5 w-0 h-0 border-l-[3px] border-l-transparent border-r-[3px] border-r-transparent border-t-[4px] border-t-gray-400" />
        </div>
      );
    case 'six-pack-ring':
      return (
        <div className="w-10 h-7 relative">
          <div className="absolute top-0 left-0 w-4 h-4 border-2 border-gray-300 rounded-full" />
          <div className="absolute top-0 right-0 w-4 h-4 border-2 border-gray-300 rounded-full" />
          <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-4 h-4 border-2 border-gray-300 rounded-full" />
        </div>
      );
    case 'food-wrapper':
      return (
        <div className="w-10 h-7 bg-gradient-to-r from-yellow-400 via-red-400 to-yellow-400 rounded-sm border border-yellow-500/50 relative overflow-hidden">
          <div className="absolute inset-0 bg-[repeating-linear-gradient(45deg,transparent,transparent_3px,rgba(255,255,255,0.15)_3px,rgba(255,255,255,0.15)_6px)]" />
          <div className="absolute top-1 left-1 text-[6px] font-bold text-white/60">CHIPS</div>
        </div>
      );
    case 'glass-bottle':
      return (
        <div className="relative w-7 h-12">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-2 h-3 bg-green-800/70 rounded-t-sm border border-green-900/50" />
          <div className="absolute top-3 w-full h-9 bg-green-700/50 rounded-b-lg border border-green-800/40">
            <div className="absolute top-1 left-1 right-1 h-full bg-gradient-to-r from-white/20 to-transparent rounded-b-lg" />
          </div>
        </div>
      );
    case 'flip-flop':
      return (
        <div className="relative w-7 h-10">
          <div className="w-full h-full bg-gradient-to-b from-blue-400 to-blue-500 rounded-[40%_40%_35%_35%] border border-blue-600/50">
            <div className="absolute top-2 left-1/2 -translate-x-1/2 w-0.5 h-4 bg-blue-700/60 rounded-full" />
            <div className="absolute top-2 left-1/2 w-3 h-0.5 bg-blue-700/60 rounded-full" style={{ transform: 'rotate(30deg)', transformOrigin: 'left' }} />
            <div className="absolute top-2 left-1/2 w-3 h-0.5 bg-blue-700/60 rounded-full" style={{ transform: 'rotate(-30deg) translateX(-100%)', transformOrigin: 'right' }} />
          </div>
        </div>
      );
    case 'bottle-cap':
      return (
        <div className="w-5 h-5 bg-gradient-to-br from-red-500 to-red-600 rounded-full border-2 border-red-700/60 relative">
          <div className="absolute inset-0.5 rounded-full border border-red-400/30 border-dashed" />
        </div>
      );
    case 'chip-bag':
      return (
        <div className="w-9 h-11 bg-gradient-to-b from-purple-500 to-purple-700 rounded-t-sm rounded-b-md border border-purple-800/50 relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-2 bg-yellow-400/80" />
          <div className="absolute top-3 left-1 text-[5px] font-bold text-yellow-300/80">CHIPS</div>
          <div className="absolute bottom-1 left-1 right-1 h-2 bg-purple-400/30 rounded-sm" />
        </div>
      );
    case 'water-bottle':
      return (
        <div className="relative w-6 h-12">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-2.5 h-2 bg-white rounded-t-sm border border-gray-300" />
          <div className="absolute top-2 w-full h-10 bg-blue-200/50 rounded-b-lg rounded-t-sm border border-blue-300/60">
            <div className="absolute bottom-0 w-full h-4 bg-blue-400/30 rounded-b-lg" />
            <div className="absolute top-1 left-0.5 right-0.5 h-2 bg-blue-100/40 rounded-sm" />
          </div>
        </div>
      );
    case 'plastic-fork':
      return (
        <div className="relative w-4 h-11">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 flex gap-px">
            <div className="w-0.5 h-3 bg-white rounded-t-full border border-gray-300/60" />
            <div className="w-0.5 h-3 bg-white rounded-t-full border border-gray-300/60" />
            <div className="w-0.5 h-3 bg-white rounded-t-full border border-gray-300/60" />
            <div className="w-0.5 h-3 bg-white rounded-t-full border border-gray-300/60" />
          </div>
          <div className="absolute top-3 left-1/2 -translate-x-1/2 w-2.5 h-8 bg-white rounded-b-sm border border-gray-300/60" />
        </div>
      );
    default:
      return <div className="w-8 h-8 bg-gray-400 rounded-full" />;
  }
}

// ===== Player Sprites =====

function BucketSprite({ fill }: { fill: number }) {
  return (
    <div className="relative w-4 h-4">
      <div className="absolute inset-x-0 bottom-0 h-3.5 bg-gradient-to-b from-red-400 to-red-600 border border-red-700/60" style={{ clipPath: 'polygon(0 0, 100% 0, 85% 100%, 15% 100%)' }} />
      <div className="absolute -top-0.5 inset-x-0 h-1 border-2 border-red-700/70 rounded-full bg-transparent" />
      {fill > 0 && (
        <div className="absolute top-0 left-1/2 -translate-x-1/2 flex gap-px">
          {Array.from({ length: Math.min(fill, 3) }).map((_, i) => (
            <div key={i} className={`w-1 h-1.5 rounded-sm ${['bg-sky-300', 'bg-green-600', 'bg-yellow-400'][i]}`} />
          ))}
        </div>
      )}
    </div>
  );
}

function WalkSprite({ moving, hasBucket, bucketFill }: { moving: boolean; hasBucket: boolean; bucketFill: number }) {
  return (
    <div className={`relative w-9 h-16 ${moving ? 'walking' : ''}`}>
      {/* hair */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-5 bg-amber-900 rounded-full" />
      <div className="absolute -top-1 left-1/2 translate-x-1 w-2.5 h-2.5 bg-amber-900 rounded-full" />
      {/* head */}
      <div className="absolute top-1 left-1/2 -translate-x-1/2 w-5 h-5 bg-orange-200 rounded-full">
        <div className="absolute top-1.5 left-1 w-1 h-1 bg-gray-800 rounded-full" />
        <div className="absolute top-1.5 right-1 w-1 h-1 bg-gray-800 rounded-full" />
        <div className="absolute bottom-1 left-1/2 -translate-x-1/2 w-2 h-0.5 bg-orange-400 rounded-full" />
      </div>
      {/* body: green Take-5 tee */}
      <div className="absolute left-1/2 -translate-x-1/2 w-7 h-6 bg-green-500 rounded-lg" style={{ top: '22px' }}>
        <div className="absolute inset-x-0 top-1 text-center text-[6px] font-black text-white leading-none">5</div>
      </div>
      {/* bucket in hand once collected */}
      {hasBucket && (
        <div className="absolute" style={{ top: '30px', right: '-8px' }}>
          <BucketSprite fill={bucketFill} />
        </div>
      )}
      {/* shorts */}
      <div className="absolute left-1/2 -translate-x-1/2 w-6 h-3 bg-blue-600 rounded-sm" style={{ top: '44px' }} />
      {/* legs */}
      <div className="player-leg player-leg-l absolute w-2 h-5 bg-orange-200 rounded-b-full" style={{ top: '54px', left: '9px' }} />
      <div className="player-leg player-leg-r absolute w-2 h-5 bg-orange-200 rounded-b-full" style={{ top: '54px', right: '9px' }} />
    </div>
  );
}

function SwimSprite({ hasBucket, bucketFill }: { hasBucket: boolean; bucketFill: number }) {
  return (
    <div className="relative w-12 h-10 swim-bob">
      {/* reaching arm */}
      <div className="absolute top-3 -left-1 w-6 h-2 bg-orange-200 rounded-full" style={{ transform: 'rotate(-20deg)' }} />
      {/* hair + head */}
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-6 h-5 bg-amber-900 rounded-full" />
      <div className="absolute top-1 left-1/2 -translate-x-1/2 w-5 h-5 bg-orange-200 rounded-full">
        <div className="absolute top-1.5 left-1 w-1 h-1 bg-gray-800 rounded-full" />
        <div className="absolute top-1.5 right-1 w-1 h-1 bg-gray-800 rounded-full" />
      </div>
      {/* shoulders in the water */}
      <div className="absolute top-5 left-1/2 -translate-x-1/2 w-8 h-3 bg-green-500 rounded-full" />
      {/* bucket bobbing alongside */}
      {hasBucket && (
        <div className="absolute -right-2 top-2">
          <BucketSprite fill={bucketFill} />
        </div>
      )}
      {/* splash line */}
      <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-12 h-2.5 bg-white/60 rounded-full blur-[1px]" />
      <div className="absolute bottom-1 -left-1 w-3 h-1.5 bg-white/70 rounded-full" />
      <div className="absolute bottom-1 -right-1 w-3 h-1.5 bg-white/70 rounded-full" />
    </div>
  );
}

// ===== Girl Scout Cameo =====
// Bobblehead style: a real Troop 4434 photo head on a cartoon body wearing
// the right uniform — blue Daisy vest, brown Brownie sash, green Junior vest,
// or the leader's volunteer tee.

function BobbleScout({ headSrc, uniform }: { headSrc: string; uniform: Uniform }) {
  const [imgFailed, setImgFailed] = useState(false);
  const tee =
    uniform === 'daisy' ? 'bg-green-500' :
    uniform === 'brownie' ? 'bg-blue-500' :
    'bg-white';
  const vest =
    uniform === 'daisy' ? 'bg-blue-600' :
    uniform === 'junior' ? 'bg-emerald-600' :
    null;
  return (
    <div className="relative w-14 h-full shrink-0 scout-bounce">
      {/* photo head (cartoon circle fallback) */}
      {!imgFailed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={headSrc}
          alt="Girl Scout"
          onError={() => setImgFailed(true)}
          className="absolute left-1/2 -translate-x-1/2 top-0 h-[44%] w-auto max-w-none z-20 drop-shadow-md"
        />
      ) : (
        <div className="absolute left-1/2 -translate-x-1/2 top-[4%] w-[40%] h-[38%] bg-orange-200 rounded-full z-20">
          <div className="absolute top-[35%] left-[22%] w-1 h-1 bg-gray-800 rounded-full" />
          <div className="absolute top-[35%] right-[22%] w-1 h-1 bg-gray-800 rounded-full" />
          <div className="absolute bottom-[18%] left-1/2 -translate-x-1/2 w-[40%] h-[10%] border-b-2 border-orange-500 rounded-full" />
        </div>
      )}
      {/* arms */}
      <div className="absolute top-[46%] left-[4%] w-[13%] h-[20%] bg-orange-200 rounded-full z-0" style={{ transform: 'rotate(35deg)' }} />
      <div className="absolute top-[38%] right-[2%] w-[13%] h-[22%] bg-orange-200 rounded-full z-0" style={{ transform: 'rotate(-45deg)' }} />
      {/* torso in uniform */}
      <div className={`absolute left-1/2 -translate-x-1/2 top-[42%] w-[64%] h-[30%] ${tee} rounded-lg z-10 overflow-hidden`}>
        {vest && (
          <>
            <div className={`absolute inset-y-0 left-0 w-[28%] ${vest} rounded-l-lg`} />
            <div className={`absolute inset-y-0 right-0 w-[28%] ${vest} rounded-r-lg`} />
            <div className="absolute bottom-[8%] left-[3%] bg-yellow-400 text-amber-900 text-[5px] font-black leading-none px-px rounded-sm z-10">4434</div>
            <div className="absolute top-[12%] right-[6%] w-1.5 h-1 bg-red-500 rounded-[1px] z-10" />
          </>
        )}
        {uniform === 'brownie' && (
          <div className="absolute -top-1 -left-2 w-[45%] h-[160%] bg-amber-800 rounded-sm z-10" style={{ transform: 'rotate(18deg)' }}>
            <div className="absolute top-[30%] left-[25%] w-2 h-1 bg-yellow-500 rounded-[1px]" />
            <div className="absolute top-[50%] left-[30%] w-1.5 h-1 bg-yellow-600 rounded-[1px]" />
          </div>
        )}
        {uniform === 'junior' && (
          <>
            <div className="absolute top-[20%] left-[8%] w-1 h-1 bg-purple-500 rounded-full z-10" />
            <div className="absolute top-[45%] left-[10%] w-1 h-1 bg-red-400 rounded-full z-10" />
            <div className="absolute top-[65%] left-[7%] w-1 h-1 bg-yellow-400 rounded-full z-10" />
          </>
        )}
        {uniform === 'leader' && (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="w-3 h-3 rounded-full border-2 border-green-600 flex items-center justify-center text-[5px] font-black text-green-700">GS</div>
          </div>
        )}
      </div>
      {/* jeans */}
      <div className="scout-leg scout-leg-l absolute top-[70%] bottom-0 left-[33%] w-[12%] bg-blue-500 rounded-b-full" />
      <div className="scout-leg scout-leg-r absolute top-[70%] bottom-0 right-[33%] w-[12%] bg-blue-500 rounded-b-full" />
    </div>
  );
}

// ===== Seagull =====

function SeagullSprite() {
  return (
    <div className="relative w-10 h-6">
      <div className="gull-wing absolute top-0 left-0 w-4 h-3 bg-gray-100 rounded-t-full border border-gray-300/50" style={{ transformOrigin: 'bottom right' }} />
      <div className="absolute top-2 left-2 w-6 h-3 bg-white rounded-full border border-gray-300/50" />
      <div className="gull-wing-r absolute top-0 right-1 w-4 h-3 bg-gray-200 rounded-t-full border border-gray-300/50" style={{ transformOrigin: 'bottom left' }} />
      <div className="absolute top-2 -right-0.5 w-2.5 h-2.5 bg-white rounded-full" />
      <div className="absolute top-3 -right-1.5 w-2 h-1 bg-orange-400 rounded-r-full" />
      <div className="absolute w-0.5 h-0.5 bg-gray-800 rounded-full" style={{ top: '10px', right: '1px' }} />
    </div>
  );
}

// ===== Rescue Animals =====

function RescueSprite({ kind }: { kind: RescueKind }) {
  if (kind === 'gull') {
    // seagull tangled in a six-pack ring on the sand
    return (
      <div className="relative w-12 h-9">
        <div className="gull-flutter absolute top-0 left-1 w-4 h-3 bg-gray-100 rounded-t-full border border-gray-300/50" style={{ transformOrigin: 'bottom right' }} />
        <div className="absolute top-2.5 left-2.5 w-7 h-4 bg-white rounded-full border border-gray-300/60" />
        <div className="absolute top-1.5 right-1 w-3 h-3 bg-white rounded-full" />
        <div className="absolute top-2.5 -right-1 w-2.5 h-1 bg-orange-400 rounded-r-full" />
        <div className="absolute w-0.5 h-0.5 bg-gray-800 rounded-full" style={{ top: '9px', right: '5px' }} />
        {/* the tangled six-pack ring */}
        <div className="absolute bottom-0 left-1 w-10 h-5 opacity-90">
          <div className="absolute top-0 left-0 w-3.5 h-3.5 border-2 border-gray-400 rounded-full" />
          <div className="absolute top-1 left-3 w-3.5 h-3.5 border-2 border-gray-400 rounded-full" />
          <div className="absolute top-0 right-0 w-3.5 h-3.5 border-2 border-gray-400 rounded-full" />
        </div>
      </div>
    );
  }
  if (kind === 'seal') {
    return (
      <div className="relative w-14 h-8 rescue-bob">
        {/* body */}
        <div className="absolute bottom-1 left-0 w-12 h-5 bg-gray-400 rounded-full" />
        <div className="absolute bottom-1.5 left-1 w-9 h-3 bg-gray-300 rounded-full" />
        {/* head */}
        <div className="absolute top-0 right-0 w-5 h-5 bg-gray-400 rounded-full">
          <div className="absolute top-1.5 left-1 w-1 h-1 bg-gray-900 rounded-full" />
          <div className="absolute top-3 left-2.5 w-1.5 h-1 bg-gray-600 rounded-full" />
        </div>
        {/* tail flipper */}
        <div className="absolute bottom-0.5 -left-1.5 w-3 h-3 bg-gray-400 rounded-l-full" style={{ transform: 'rotate(20deg)' }} />
        {/* splash */}
        <div className="absolute -bottom-0.5 left-1 w-12 h-1.5 bg-white/50 rounded-full blur-[1px]" />
      </div>
    );
  }
  // turtle
  return (
    <div className="relative w-12 h-8 rescue-bob">
      {/* shell */}
      <div className="absolute bottom-1 left-1 w-9 h-5 bg-green-700 rounded-[50%] border border-green-900/40">
        <div className="absolute top-1 left-2 w-2 h-1.5 bg-green-600 rounded-sm" />
        <div className="absolute top-1 left-4.5 w-2 h-1.5 bg-green-600 rounded-sm" style={{ left: '18px' }} />
        <div className="absolute bottom-1 left-3 w-2 h-1.5 bg-green-600 rounded-sm" />
      </div>
      {/* head */}
      <div className="absolute top-0.5 right-0 w-3.5 h-3.5 bg-green-500 rounded-full">
        <div className="absolute top-1 left-0.5 w-0.5 h-0.5 bg-gray-900 rounded-full" />
      </div>
      {/* flippers */}
      <div className="absolute bottom-0 left-0 w-3 h-1.5 bg-green-500 rounded-full" style={{ transform: 'rotate(-25deg)' }} />
      <div className="absolute bottom-0 right-2 w-3 h-1.5 bg-green-500 rounded-full" style={{ transform: 'rotate(25deg)' }} />
      {/* splash */}
      <div className="absolute -bottom-0.5 left-1 w-10 h-1.5 bg-white/50 rounded-full blur-[1px]" />
    </div>
  );
}

// ===== Whales =====

function WhaleSprite({ kind }: { kind: WhaleKind }) {
  if (kind === 'humpback') {
    return (
      <div className="relative w-24 h-12">
        <div className="whale-spout absolute -top-3 left-4 w-0.5 h-4 bg-white/70 rounded-full" />
        <div className="whale-spout absolute -top-2 left-5 w-0.5 h-3 bg-white/60 rounded-full" style={{ transform: 'rotate(20deg)' }} />
        {/* arched back */}
        <div className="absolute bottom-0 left-0 w-20 h-9 bg-slate-600 rounded-t-[70%]" />
        <div className="absolute bottom-0 left-1 w-18 h-4 bg-slate-500/60 rounded-t-full" style={{ width: '72px' }} />
        {/* dorsal fin */}
        <div className="absolute top-0 left-10 w-3 h-3 bg-slate-700" style={{ clipPath: 'polygon(0 100%, 50% 0, 100% 100%)' }} />
        {/* fluke */}
        <div className="absolute bottom-0 right-0 w-6 h-5 bg-slate-600" style={{ clipPath: 'polygon(50% 100%, 0 0, 45% 35%, 55% 35%, 100% 0)' }} />
      </div>
    );
  }
  if (kind === 'blue') {
    return (
      <div className="relative w-32 h-10">
        <div className="whale-spout absolute -top-5 left-4 w-1 h-6 bg-white/70 rounded-full" />
        <div className="whale-spout absolute -top-4 left-6 w-0.5 h-5 bg-white/60 rounded-full" style={{ transform: 'rotate(15deg)' }} />
        {/* long back */}
        <div className="absolute bottom-0 left-0 w-28 h-6 bg-sky-800 rounded-t-[100%_100%]" style={{ borderRadius: '100% 100% 0 0 / 220% 220% 0 0' }} />
        <div className="absolute bottom-0 left-2 w-24 h-3 bg-sky-700/70 rounded-t-full" />
        {/* tiny dorsal fin far back */}
        <div className="absolute top-1 right-6 w-2 h-2 bg-sky-900" style={{ clipPath: 'polygon(0 100%, 60% 0, 100% 100%)' }} />
      </div>
    );
  }
  // Whale-a-mina: Rockaway's mosaic whale — tiled body, a sun for one eye,
  // a moon on her flank, and a great big grin.
  return (
    <div className="relative w-36 h-[72px]">
      <div className="whale-spout absolute -top-2 text-[11px]" style={{ left: '96px' }}>✨</div>
      <div className="whale-spout absolute -top-4 text-[9px]" style={{ left: '106px', animationDelay: '-0.6s' }}>✨</div>
      <svg viewBox="0 0 140 70" className="w-full h-full drop-shadow-md">
        <defs>
          <clipPath id="wm-body">
            <path d="M4 8 C12 22 14 28 22 32 C40 18 68 10 94 13 C119 16 134 30 136 46 C136 58 127 66 108 67 L32 67 C21 61 16 52 14 44 C10 36 6 30 1 26 C7 23 7 16 4 8 Z" />
          </clipPath>
        </defs>
        {/* body base (deep blue, the grout between tiles) */}
        <path d="M4 8 C12 22 14 28 22 32 C40 18 68 10 94 13 C119 16 134 30 136 46 C136 58 127 66 108 67 L32 67 C21 61 16 52 14 44 C10 36 6 30 1 26 C7 23 7 16 4 8 Z" fill="#1e40af" />
        <g clipPath="url(#wm-body)">
          {/* mosaic tile rows */}
          <g opacity="0.9">
            <rect x="24" y="24" width="8" height="8" rx="1.5" fill="#5eead4" transform="rotate(6 28 28)" />
            <rect x="35" y="19" width="8" height="8" rx="1.5" fill="#34d399" transform="rotate(-8 39 23)" />
            <rect x="46" y="15" width="8" height="8" rx="1.5" fill="#f0f9ff" transform="rotate(5 50 19)" />
            <rect x="57" y="13" width="8" height="8" rx="1.5" fill="#2563eb" transform="rotate(-5 61 17)" />
            <rect x="68" y="12" width="8" height="8" rx="1.5" fill="#a7f3d0" transform="rotate(9 72 16)" />
            <rect x="80" y="13" width="8" height="8" rx="1.5" fill="#38bdf8" transform="rotate(-7 84 17)" />
            <rect x="91" y="15" width="8" height="8" rx="1.5" fill="#93c5fd" transform="rotate(6 95 19)" />
            <rect x="27" y="35" width="8" height="8" rx="1.5" fill="#a7f3d0" transform="rotate(-9 31 39)" />
            <rect x="38" y="30" width="8" height="8" rx="1.5" fill="#38bdf8" transform="rotate(7 42 34)" />
            <rect x="49" y="26" width="8" height="8" rx="1.5" fill="#ffffff" transform="rotate(-6 53 30)" />
            <rect x="60" y="24" width="8" height="8" rx="1.5" fill="#5eead4" transform="rotate(8 64 28)" />
            <rect x="71" y="23" width="8" height="8" rx="1.5" fill="#f0f9ff" transform="rotate(-8 75 27)" />
            <rect x="88" y="26" width="8" height="8" rx="1.5" fill="#34d399" transform="rotate(5 92 30)" />
            <rect x="22" y="46" width="8" height="8" rx="1.5" fill="#2563eb" transform="rotate(6 26 50)" />
            <rect x="33" y="42" width="8" height="8" rx="1.5" fill="#93c5fd" transform="rotate(-7 37 46)" />
            <rect x="44" y="38" width="8" height="8" rx="1.5" fill="#a7f3d0" transform="rotate(9 48 42)" />
            <rect x="55" y="36" width="8" height="8" rx="1.5" fill="#38bdf8" transform="rotate(-5 59 40)" />
            <rect x="66" y="35" width="8" height="8" rx="1.5" fill="#ffffff" transform="rotate(7 70 39)" />
            <rect x="77" y="36" width="8" height="8" rx="1.5" fill="#5eead4" transform="rotate(-9 81 40)" />
            <rect x="2" y="12" width="7" height="7" rx="1.5" fill="#f0f9ff" transform="rotate(12 5 15)" />
            <rect x="6" y="22" width="7" height="7" rx="1.5" fill="#34d399" transform="rotate(-10 9 25)" />
            <rect x="8" y="34" width="7" height="7" rx="1.5" fill="#38bdf8" transform="rotate(8 11 37)" />
            <rect x="100" y="20" width="8" height="8" rx="1.5" fill="#f0f9ff" transform="rotate(-6 104 24)" />
            <rect x="120" y="28" width="8" height="8" rx="1.5" fill="#5eead4" transform="rotate(8 124 32)" />
            <rect x="125" y="40" width="8" height="8" rx="1.5" fill="#34d399" transform="rotate(-7 129 44)" />
          </g>
          {/* pale ridged belly */}
          <path d="M30 67 L110 67 C122 66 129 61 132 54 L28 54 Z" fill="#dbeafe" opacity="0.75" />
          <line x1="30" y1="58" x2="128" y2="58" stroke="#93c5fd" strokeWidth="1" opacity="0.8" />
          <line x1="30" y1="62" x2="124" y2="62" stroke="#93c5fd" strokeWidth="1" opacity="0.8" />
          {/* crescent moon on her flank (sun for one eye, moon for the other!) */}
          <path d="M52 50 a7 7 0 1 0 8 9 a5.5 5.5 0 1 1 -8 -9" fill="#f8fafc" opacity="0.95" transform="rotate(-15 56 55)" />
        </g>
        {/* sun eye */}
        <g>
          <g stroke="#f59e0b" strokeWidth="2" strokeLinecap="round">
            <line x1="112" y1="20" x2="112" y2="16" />
            <line x1="112" y1="44" x2="112" y2="48" />
            <line x1="100" y1="32" x2="96" y2="32" />
            <line x1="124" y1="32" x2="128" y2="32" />
            <line x1="104" y1="24" x2="101" y2="21" />
            <line x1="120" y1="24" x2="123" y2="21" />
            <line x1="104" y1="40" x2="101" y2="43" />
            <line x1="120" y1="40" x2="123" y2="43" />
          </g>
          <circle cx="112" cy="32" r="9" fill="#fbbf24" stroke="#f59e0b" strokeWidth="1.5" />
          <circle cx="112" cy="32" r="5.5" fill="#fde68a" />
          <circle cx="113.5" cy="31" r="2.4" fill="#78350f" />
          <circle cx="114.5" cy="30" r="0.8" fill="#fff" />
        </g>
        {/* the famous grin */}
        <path d="M92 56 Q114 64 134 51" stroke="#ffffff" strokeWidth="3.5" fill="none" strokeLinecap="round" />
        <path d="M96 58.5 Q114 65 130 55.5" stroke="#fca5a5" strokeWidth="1.5" fill="none" strokeLinecap="round" opacity="0.9" />
      </svg>
    </div>
  );
}

// ===== Bucket & Receptacle (scene objects) =====

function BeachBucket() {
  return (
    <div className="relative w-8 h-8 anim-wobble">
      <div className="absolute inset-x-0 bottom-0 h-6 bg-gradient-to-b from-red-400 to-red-600 border border-red-700/60" style={{ clipPath: 'polygon(0 0, 100% 0, 82% 100%, 18% 100%)' }} />
      <div className="absolute top-0 inset-x-0 h-2 border-2 border-red-700/70 rounded-full bg-transparent" />
      <div className="absolute top-2 left-1.5 w-1.5 h-4 bg-white/30 rounded-full" style={{ transform: 'rotate(8deg)' }} />
    </div>
  );
}

function TrashCan() {
  return (
    <div className="relative w-10 h-12">
      {/* lid */}
      <div className="absolute top-0 inset-x-0 h-2.5 bg-green-800 rounded-t-lg border border-green-900/50" />
      <div className="absolute -top-1 left-1/2 -translate-x-1/2 w-3 h-1.5 bg-green-900 rounded-t-sm" />
      {/* body */}
      <div className="absolute top-2 inset-x-0.5 bottom-0 bg-gradient-to-b from-green-600 to-green-700 rounded-b-md border border-green-800/50">
        <div className="absolute inset-x-1 top-1.5 text-center text-[6px] font-black text-white/90 leading-none">TAKE</div>
        <div className="absolute inset-x-1 top-3.5 text-center text-[10px] font-black text-yellow-300 leading-none">5</div>
        {/* recycle-ish arrows */}
        <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 w-4 h-4 border-2 border-white/60 rounded-full border-t-transparent" style={{ transform: 'rotate(45deg)' }} />
      </div>
    </div>
  );
}

// ===== Helpers =====

function rand(min: number, max: number) {
  return min + Math.random() * (max - min);
}

function randomPos(zone: 'sand' | 'shoreline' | 'water') {
  if (zone === 'water') return { x: rand(6, 90), y: rand(29, 41) };
  const cfg = zone === 'shoreline' ? ZONES.shoreline : ZONES.sand;
  return { x: rand(5, 87), y: rand(cfg.topMin, cfg.topMax) };
}

function generateTrash(cfg: LevelConfig): TrashItem[] {
  const shuffled = [...TRASH_CATALOG].sort(() => Math.random() - 0.5);
  const selected = shuffled.slice(0, Math.min(cfg.trash, shuffled.length));
  const waterCount = Math.round(cfg.trash * cfg.waterFrac);

  // put shoreline/both types in the water first so it looks natural
  selected.sort((a, b) => {
    const w = (t: TrashType) => (t.zone === 'shoreline' ? 0 : t.zone === 'both' ? 1 : 2);
    return w(a) - w(b);
  });

  return selected.map((trashType, index) => {
    const floating = index < waterCount;
    const zone: TrashItem['zone'] = floating
      ? 'water'
      : trashType.zone === 'shoreline' ? 'shoreline'
      : trashType.zone === 'both' ? (Math.random() > 0.4 ? 'sand' : 'shoreline')
      : 'sand';
    const pos = randomPos(zone);
    return {
      id: index,
      typeKey: trashType.key,
      x: pos.x,
      y: pos.y,
      baseY: pos.y,
      rotation: Math.floor(Math.random() * 60) - 30,
      zIndex: 10 + index,
      zone,
      floating,
      driftSpeed: floating && cfg.drift > 0 ? cfg.drift * rand(0.5, 1.5) * (Math.random() < 0.5 ? -1 : 1) : 0,
      phase: rand(0, Math.PI * 2),
    };
  });
}

function getTrashType(key: string): TrashType {
  return TRASH_CATALOG.find(t => t.key === key)!;
}

// distance in scene-height units (scene is 4:3, so x% steps are 1.33x bigger)
function sceneDist(ax: number, ay: number, bx: number, by: number) {
  return Math.hypot((ax - bx) * 1.33, ay - by);
}

// ===== Main Component =====

export default function BeachCleanupGame() {
  const [level, setLevel] = useState(0); // 0 splash, 1-5 game, 6 final
  const [trashItems, setTrashItems] = useState<TrashItem[]>([]);
  const [carried, setCarried] = useState<number[]>([]);   // in the bucket
  const [dumped, setDumped] = useState<number[]>([]);     // safely in the can
  const [bucketHeld, setBucketHeld] = useState(false);
  const [score, setScore] = useState(0);
  const [showFact, setShowFact] = useState<string | null>(null);
  const [collecting, setCollecting] = useState<Record<number, string>>({});
  const [rescues, setRescues] = useState<Rescue[]>([]);
  const [whale, setWhale] = useState<WhaleSighting | null>(null);
  const [tideActive, setTideActive] = useState(false);
  const [ripples, setRipples] = useState<RippleEffect[]>([]);
  const [sandParticles, setSandParticles] = useState<SandParticle[]>([]);
  const [scoutActive, setScoutActive] = useState(false);
  const [cameoHeads, setCameoHeads] = useState<number[]>([]);
  const [, setTick] = useState(0);

  // Live game state lives in refs; the rAF loop mutates them and forces a re-render.
  const playerRef = useRef({ x: 50, y: 74, facing: 1, moving: false, swimming: false });
  const keysRef = useRef<Set<string>>(new Set());
  const trashRef = useRef<TrashItem[]>([]);
  const posRef = useRef<Record<number, { x: number; y: number }>>({});
  const carriedRef = useRef<number[]>([]);
  const dumpedRef = useRef<number[]>([]);
  const bucketHeldRef = useRef(false);
  const bucketPosRef = useRef({ x: 30, y: 70 });
  const canPosRef = useRef({ x: 80, y: 60 });
  const collectingRef = useRef<Record<number, string>>({});
  const gullsRef = useRef<Seagull[]>([]);
  const rescuesRef = useRef<Rescue[]>([]);
  const whaleRef = useRef<WhaleSighting | null>(null);
  const whaleNextRef = useRef(0);
  const tideRef = useRef({ active: false, start: 0, converted: false });
  const tideNextRef = useRef(0);
  const scoutQueueRef = useRef<number[]>([]);
  const invulnUntilRef = useRef(0);
  const nearRef = useRef<NearTarget>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cfg = level >= 1 && level <= 5 ? LEVELS[level - 1] : null;
  const complete = cfg !== null && trashItems.length > 0 && dumped.length === trashItems.length;

  const showToast = useCallback((msg: string, ms = 3000) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setShowFact(msg);
    toastTimerRef.current = setTimeout(() => setShowFact(null), ms);
  }, []);

  const spawnSandParticles = useCallback((x: number, y: number) => {
    const particles: SandParticle[] = [];
    for (let i = 0; i < 8; i++) {
      const angle = Math.random() * Math.PI * 2;
      const distance = 15 + Math.random() * 30;
      particles.push({
        id: Date.now() + i + Math.random(),
        x,
        y,
        dx: Math.cos(angle) * distance,
        dy: Math.sin(angle) * distance,
      });
    }
    setSandParticles(prev => [...prev, ...particles].slice(-50));
    setTimeout(() => {
      setSandParticles(prev => prev.filter(p => !particles.find(np => np.id === p.id)));
    }, 600);
  }, []);

  const addRipple = useCallback((x: number, y: number) => {
    const ripple = { id: Date.now() + Math.random(), x, y };
    setRipples(prev => [...prev.slice(-4), ripple]);
    setTimeout(() => setRipples(prev => prev.filter(r => r.id !== ripple.id)), 1000);
  }, []);

  const playClick = () => new Audio('/click.mp3').play().catch(() => {});

  // GRAB does the right thing for whatever is closest: bucket, trash, can, or rescue.
  const grab = useCallback(() => {
    const target = nearRef.current;
    if (!target) return;

    if (target.type === 'bucket') {
      bucketHeldRef.current = true;
      setBucketHeld(true);
      playClick();
      showToast('You got the bucket! It holds 5 pieces of trash — Take 5!');
      return;
    }

    if (target.type === 'can') {
      const n = carriedRef.current.length;
      if (n === 0) return;
      dumpedRef.current = [...dumpedRef.current, ...carriedRef.current];
      carriedRef.current = [];
      setDumped(dumpedRef.current);
      setCarried([]);
      playClick();
      showToast(`Dumped ${n} piece${n > 1 ? 's' : ''} of trash — nice work! 🗑️`);
      return;
    }

    if (target.type === 'rescue') {
      const rescue = rescuesRef.current.find(r => r.id === target.id);
      if (!rescue || rescue.saved) return;
      rescue.saved = true;
      setRescues([...rescuesRef.current]);
      setScore(prev => prev + RESCUE_POINTS);
      playClick();
      showToast(RESCUE_TOASTS[rescue.kind], 3600);
      if (rescue.kind === 'gull') spawnSandParticles(rescue.x, rescue.y);
      else addRipple(rescue.x, rescue.y);
      return;
    }

    // trash
    const id = target.id;
    if (!bucketHeldRef.current || carriedRef.current.length >= BUCKET_CAPACITY) return;
    if (carriedRef.current.includes(id) || dumpedRef.current.includes(id) || collectingRef.current[id]) return;
    const item = trashRef.current.find(t => t.id === id);
    if (!item) return;
    const trashType = getTrashType(item.typeKey);

    playClick();
    collectingRef.current = { ...collectingRef.current, [id]: trashType.collectAnimation };
    setCollecting(collectingRef.current);

    setTimeout(() => {
      carriedRef.current = [...carriedRef.current, id];
      setCarried(carriedRef.current);
      setScore(prev => prev + trashType.points);
      if (carriedRef.current.length >= BUCKET_CAPACITY) {
        showToast('Bucket full! Dump it in the Take-5 trash can! 🪣');
      }
    }, 400);

    if (carriedRef.current.length + 1 < BUCKET_CAPACITY) {
      showToast(`+${trashType.points} — ${trashType.fact}`);
    }

    const pos = posRef.current[id];
    if (item.zone === 'water') addRipple(pos.x, pos.y);
    else spawnSandParticles(pos.x, pos.y);
  }, [showToast, addRipple, spawnSandParticles]);

  const makeGull = useCallback((levelNum: number): Seagull => {
    const dir = Math.random() < 0.5 ? 1 : -1;
    return {
      id: Math.random(),
      x: dir === 1 ? rand(-40, -10) : rand(110, 140),
      baseY: rand(24, 44),
      y: 30,
      dir: dir as 1 | -1,
      speed: rand(8, 14) + levelNum * 1.5,
      phase: rand(0, Math.PI * 2),
    };
  }, []);

  // Dev-only helper for jumping levels while testing (not present in production builds)
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') {
      (window as unknown as Record<string, unknown>).__take5 = {
        setLevel,
        whale: (kind: WhaleKind) => {
          whaleRef.current = { kind, x: 45, until: performance.now() + 6000 };
          setWhale(whaleRef.current);
        },
        state: () => ({
          player: { ...playerRef.current },
          bucket: { ...bucketPosRef.current, held: bucketHeldRef.current },
          can: { ...canPosRef.current },
          carried: [...carriedRef.current],
          dumped: [...dumpedRef.current],
          trash: trashRef.current
            .filter(t => !carriedRef.current.includes(t.id) && !dumpedRef.current.includes(t.id))
            .map(t => ({ id: t.id, ...posRef.current[t.id] })),
          rescues: rescuesRef.current.filter(r => !r.saved).map(r => ({ id: r.id, kind: r.kind, x: r.x, y: r.y })),
          gulls: gullsRef.current.map(g => ({ x: g.x, y: g.y })),
          whale: whaleRef.current,
          near: nearRef.current,
        }),
      };
    }
  }, []);

  // ----- Level setup -----
  useEffect(() => {
    if (level < 1 || level > 5) return;
    const levelCfg = LEVELS[level - 1];
    const items = generateTrash(levelCfg);
    trashRef.current = items;
    posRef.current = {};
    items.forEach(i => { posRef.current[i.id] = { x: i.x, y: i.y }; });
    setTrashItems(items);
    carriedRef.current = [];
    setCarried([]);
    dumpedRef.current = [];
    setDumped([]);
    collectingRef.current = {};
    setCollecting({});
    playerRef.current = { x: 50, y: 74, facing: 1, moving: false, swimming: false };

    // bucket spawns on one side of the beach, the Take-5 can on the other
    bucketHeldRef.current = false;
    setBucketHeld(false);
    const bucketLeft = Math.random() < 0.5;
    bucketPosRef.current = { x: bucketLeft ? rand(10, 35) : rand(62, 88), y: rand(62, 84) };
    canPosRef.current = { x: bucketLeft ? rand(62, 88) : rand(10, 35), y: rand(58, 70) };

    gullsRef.current = Array.from({ length: levelCfg.seagulls }, () => makeGull(level));

    rescuesRef.current = levelCfg.rescues.map((kind, i) => {
      const pos = kind === 'gull' ? randomPos('sand') : randomPos('water');
      return { id: i, kind, x: pos.x, y: pos.y, saved: false };
    });
    setRescues([...rescuesRef.current]);

    whaleRef.current = null;
    setWhale(null);
    // Whales are a rare surprise — the first one takes a while to show up.
    whaleNextRef.current = performance.now() + rand(20000, 40000);

    tideRef.current = { active: false, start: 0, converted: false };
    setTideActive(false);
    tideNextRef.current = performance.now() + rand(12000, 22000);

    invulnUntilRef.current = 0;
    nearRef.current = null;

    // Pick who runs across this level: a random scout, and on the final
    // level the leader brings two scouts along for the big Take-5 message.
    const kidIndices = SCOUT_HEADS.map((_, i) => i).filter(i => i !== LEADER_INDEX);
    if (scoutQueueRef.current.length < 2) {
      scoutQueueRef.current = kidIndices.sort(() => Math.random() - 0.5);
    }
    if (level === 5) {
      setCameoHeads([scoutQueueRef.current.shift()!, LEADER_INDEX, scoutQueueRef.current.shift()!]);
    } else {
      setCameoHeads([scoutQueueRef.current.shift()!]);
    }

    setScoutActive(false);
    const t1 = setTimeout(() => setScoutActive(true), SCOUT_DELAY_MS);
    const t2 = setTimeout(() => setScoutActive(false), SCOUT_DELAY_MS + SCOUT_RUN_MS);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [level, makeGull]);

  // ----- Confetti on completion -----
  useEffect(() => {
    if (complete) {
      confetti({ particleCount: 150, spread: 80, origin: { y: 0.6 } });
    }
  }, [complete]);

  // ----- Keyboard -----
  useEffect(() => {
    if (level < 1 || level > 5) return;
    const keyMap: Record<string, string> = {
      arrowup: 'up', w: 'up',
      arrowdown: 'down', s: 'down',
      arrowleft: 'left', a: 'left',
      arrowright: 'right', d: 'right',
    };
    const onDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === ' ' || k === 'spacebar' || k === 'enter') {
        e.preventDefault();
        grab();
        return;
      }
      if (keyMap[k]) {
        if (k.startsWith('arrow')) e.preventDefault();
        keysRef.current.add(keyMap[k]);
      }
    };
    const onUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (keyMap[k]) keysRef.current.delete(keyMap[k]);
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    const keys = keysRef.current;
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      keys.clear();
    };
  }, [level, grab]);

  // ----- Game loop -----
  useEffect(() => {
    if (level < 1 || level > 5) return;
    let raf = 0;
    let last = performance.now();

    const steal = (now: number) => {
      const held = carriedRef.current;
      const stealId = held[Math.floor(Math.random() * held.length)];
      invulnUntilRef.current = now + 3000;
      carriedRef.current = held.filter(i => i !== stealId);
      setCarried(carriedRef.current);
      const item = trashRef.current.find(t => t.id === stealId)!;
      const trashType = getTrashType(item.typeKey);
      const pos = randomPos(item.zone);
      posRef.current[stealId] = pos;
      item.baseY = pos.y;
      delete collectingRef.current[stealId];
      setCollecting({ ...collectingRef.current });
      setScore(prev => Math.max(0, prev - trashType.points));
      showToast(`A seagull snatched the ${trashType.label} from your bucket! Grab it again!`);
    };

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;
      const p = playerRef.current;
      const keys = keysRef.current;

      // --- player movement ---
      let dx = 0, dy = 0;
      if (keys.has('left')) dx -= 1;
      if (keys.has('right')) dx += 1;
      if (keys.has('up')) dy -= 1;
      if (keys.has('down')) dy += 1;
      if (dx !== 0 && dy !== 0) { dx *= 0.707; dy *= 0.707; }
      const speedMul = p.swimming ? 0.55 : 1;
      p.x = Math.min(94, Math.max(3, p.x + dx * 32 * speedMul * dt));
      const newY = Math.min(86, Math.max(29, p.y + dy * 24 * speedMul * dt));
      if (p.y >= SWIM_LINE && newY < SWIM_LINE) addRipple(p.x, SWIM_LINE); // splash!
      p.y = newY;
      if (dx !== 0) p.facing = dx > 0 ? 1 : -1;
      p.moving = dx !== 0 || dy !== 0;
      p.swimming = p.y < SWIM_LINE;

      // --- drifting trash ---
      for (const item of trashRef.current) {
        if (!item.floating) continue;
        if (carriedRef.current.includes(item.id) || dumpedRef.current.includes(item.id)) continue;
        const pos = posRef.current[item.id];
        if (item.driftSpeed !== 0) {
          pos.x += item.driftSpeed * dt;
          if (pos.x < 5) { pos.x = 5; item.driftSpeed = Math.abs(item.driftSpeed); }
          if (pos.x > 91) { pos.x = 91; item.driftSpeed = -Math.abs(item.driftSpeed); }
        }
        pos.y = item.baseY + Math.sin(t * 1.5 + item.phase) * 1.2;
      }

      // --- seagulls ---
      for (const g of gullsRef.current) {
        g.x += g.dir * g.speed * dt;
        g.y = g.baseY + Math.sin(t * 2.5 + g.phase) * 3;
        if ((g.dir === 1 && g.x > 115) || (g.dir === -1 && g.x < -15)) {
          Object.assign(g, makeGull(level));
        } else if (
          now > invulnUntilRef.current &&
          carriedRef.current.length > 0 &&
          sceneDist(g.x, g.y, p.x, p.y - 4) < STEAL_RADIUS
        ) {
          steal(now);
        }
      }

      // --- whale sightings (rare — a real surprise when one surfaces) ---
      if (whaleRef.current && now > whaleRef.current.until) {
        whaleRef.current = null;
        setWhale(null);
        whaleNextRef.current = now + rand(30000, 60000);
      } else if (!whaleRef.current && now > whaleNextRef.current) {
        const roll = Math.random();
        const kind: WhaleKind = roll < 0.15 ? 'whalemina' : roll < 0.6 ? 'humpback' : 'blue';
        whaleRef.current = { kind, x: rand(12, 75), until: now + 6000 };
        setWhale(whaleRef.current);
      }

      // --- the tide comes in (final level): washes beach trash out to sea ---
      const levelCfg = LEVELS[level - 1];
      if (levelCfg.tide) {
        const tide = tideRef.current;
        if (!tide.active && now > tideNextRef.current) {
          tide.active = true;
          tide.start = now;
          tide.converted = false;
          setTideActive(true);
          showToast('🌊 The tide is coming in!');
        }
        if (tide.active) {
          if (!tide.converted && now - tide.start > 1600) {
            tide.converted = true;
            const landIds = trashRef.current
              .filter(i => !i.floating
                && !carriedRef.current.includes(i.id)
                && !dumpedRef.current.includes(i.id)
                && !collectingRef.current[i.id])
              .map(i => i.id);
            const washed = landIds.sort(() => Math.random() - 0.5).slice(0, 3);
            for (const id of washed) {
              const item = trashRef.current.find(it => it.id === id)!;
              const pos = posRef.current[id];
              item.floating = true;
              item.zone = 'water';
              item.baseY = rand(29, 41);
              item.driftSpeed = levelCfg.drift * rand(0.5, 1.5) * (Math.random() < 0.5 ? -1 : 1);
              item.phase = rand(0, Math.PI * 2);
              posRef.current[id] = {
                x: Math.min(90, Math.max(6, pos.x + rand(-8, 8))),
                y: item.baseY,
              };
              addRipple(posRef.current[id].x, item.baseY);
            }
            if (washed.length > 0) {
              showToast(`🌊 The tide washed ${washed.length} piece${washed.length > 1 ? 's' : ''} of trash into the ocean! Swim for it!`);
            }
          }
          if (now - tide.start > 3500) {
            tide.active = false;
            setTideActive(false);
            tideNextRef.current = now + rand(22000, 40000);
          }
        }
      }

      // --- nearest grabbable target ---
      let best: NearTarget = null;
      let bestD = PICK_RADIUS;
      const consider = (d: number, target: NearTarget) => {
        if (d < bestD) { bestD = d; best = target; }
      };
      for (const r of rescuesRef.current) {
        if (!r.saved) consider(sceneDist(r.x, r.y, p.x, p.y - 2), { type: 'rescue', id: r.id });
      }
      if (!bucketHeldRef.current) {
        const b = bucketPosRef.current;
        consider(sceneDist(b.x, b.y, p.x, p.y - 2), { type: 'bucket' });
      } else {
        if (carriedRef.current.length < BUCKET_CAPACITY) {
          for (const item of trashRef.current) {
            if (carriedRef.current.includes(item.id) || dumpedRef.current.includes(item.id) || collectingRef.current[item.id]) continue;
            const pos = posRef.current[item.id];
            consider(sceneDist(pos.x, pos.y, p.x, p.y - 2), { type: 'trash', id: item.id });
          }
        }
        if (carriedRef.current.length > 0) {
          const c = canPosRef.current;
          consider(sceneDist(c.x, c.y, p.x, p.y - 2), { type: 'can' });
        }
      }
      nearRef.current = best;

      setTick(v => v + 1);
      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [level, makeGull, addRipple, showToast]);

  // ----- Ambient click effects (ripples in water, sand puffs on land) -----
  const handleSceneClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button')) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const yPercent = ((e.clientY - rect.top) / rect.height) * 100;
    const xPercent = ((e.clientX - rect.left) / rect.width) * 100;
    if (yPercent >= ZONES.water.topMin && yPercent <= ZONES.shoreline.topMin) {
      addRipple(xPercent, yPercent);
    } else if (yPercent >= ZONES.sand.topMin) {
      spawnSandParticles(xPercent, yPercent);
    }
  };

  const dpadPress = (dir: string, on: boolean) => (e: React.PointerEvent) => {
    e.preventDefault();
    if (on) keysRef.current.add(dir);
    else keysRef.current.delete(dir);
  };

  const handleStart = () => { setScore(0); setLevel(1); };
  const handleReplay = () => { setScore(0); setLevel(1); };

  const p = playerRef.current;
  const near = nearRef.current;
  const invulnerable = typeof performance !== 'undefined' && performance.now() < invulnUntilRef.current;
  const grabLabel =
    near?.type === 'bucket' ? 'BUCKET!' :
    near?.type === 'can' ? 'DUMP!' :
    near?.type === 'rescue' ? 'SAVE!' :
    near?.type === 'trash' ? 'GRAB!' : null;

  const nearPos =
    near?.type === 'bucket' ? bucketPosRef.current :
    near?.type === 'can' ? canPosRef.current :
    near?.type === 'rescue' ? rescuesRef.current.find(r => r.id === near.id) :
    near?.type === 'trash' ? posRef.current[near.id] :
    null;

  return (
    <div className="p-4 max-w-screen-md mx-auto">
      {/* ===== Splash Screen ===== */}
      {level === 0 && (
        <div className="max-w-2xl mx-auto bg-gradient-to-b from-sky-100 to-yellow-50 shadow-xl rounded-xl p-8 space-y-4 text-center">
          <h1 className="font-beach text-4xl sm:text-5xl text-blue-600 mb-1">Rockaway Beach Take-5</h1>
          <p className="font-beach text-lg text-green-700">A beach cleanup game from Girl Scout Troop 4434</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/take5.jpg" alt="Girl Scout Troop 4434 on Rockaway Beach shouting Take 5!" className="mx-auto max-h-72 rounded-xl shadow-md" />
          <p className="font-beach text-2xl text-blue-500">🌊 Catch a wave and Take 5! 🏄‍♀️</p>
          <div className="text-base text-gray-600 space-y-1">
            <p><strong>1.</strong> Grab the bucket — it holds 5 pieces of trash. <strong>2.</strong> Fill it up. <strong>3.</strong> Dump it in the Take-5 trash can. Repeat until the beach sparkles!</p>
            <p>Swim out for floating trash, and <strong>rescue</strong> tangled seagulls, seals, and sea turtles for bonus points.</p>
            <p className="font-semibold">Move: arrow keys / WASD or the on-screen pad · Act: <kbd className="px-1.5 py-0.5 bg-white rounded border border-gray-300 text-sm">Space</kbd> or the GRAB button</p>
            <p>Watch out for hungry seagulls — and keep an eye on the waves for whales… maybe even Whale-a-mina! 🐋</p>
          </div>
          <button
            onClick={handleStart}
            className="mt-4 bg-blue-500 hover:bg-blue-600 transition text-white text-xl px-8 py-3 rounded-full shadow-lg"
          >
            Start Cleanup
          </button>
        </div>
      )}

      {/* ===== Game Levels ===== */}
      {cfg && (
        <div
          className="beach-scene relative w-full aspect-[4/3] rounded-xl shadow-md overflow-hidden select-none touch-none"
          onClick={handleSceneClick}
        >
          {/* Clouds */}
          <div className="cloud" style={{ top: '5%', left: '-10%', width: 80, height: 30, animationDuration: '25s' }} />
          <div className="cloud" style={{ top: '10%', left: '-30%', width: 120, height: 40, animationDuration: '35s', animationDelay: '-10s' }} />
          <div className="cloud" style={{ top: '3%', left: '-50%', width: 60, height: 22, animationDuration: '30s', animationDelay: '-20s' }} />

          {/* Whale sighting (behind everything in the water) */}
          {whale && (
            <div className="whale-rise absolute z-[6] pointer-events-none" style={{ left: `${whale.x}%`, top: '31%' }}>
              <div className="absolute -top-7 left-1/2 -translate-x-1/2 bg-white/90 text-blue-900 text-[9px] sm:text-[11px] font-bold rounded-full px-2 py-0.5 whitespace-nowrap shadow">
                {WHALE_LABELS[whale.kind]}
              </div>
              <WhaleSprite kind={whale.kind} />
            </div>
          )}

          {/* Waves */}
          <div className="wave wave-1" />
          <div className="wave wave-2" />
          <div className="wave wave-3" />

          {/* Incoming tide surge (final level) */}
          {tideActive && <div className="tide-surge" />}

          {/* HUD */}
          <div className="absolute top-0 left-0 right-0 p-2 sm:p-3 flex justify-between items-start pointer-events-none z-50">
            <div className="bg-black/50 text-white rounded-lg px-2 sm:px-3 py-1 text-xs sm:text-sm font-bold backdrop-blur-sm">
              Score: {score}
            </div>
            <div className="bg-black/50 text-white rounded-lg px-2 sm:px-3 py-1 text-xs sm:text-sm font-bold backdrop-blur-sm text-center">
              Level {level}/5
              <span className="hidden sm:inline"> · {cfg.name}</span>
            </div>
            <div className="bg-black/50 text-white rounded-lg px-2 sm:px-3 py-1 text-xs sm:text-sm font-bold backdrop-blur-sm text-right">
              {bucketHeld ? `🪣 ${carried.length}/${BUCKET_CAPACITY}` : '🪣 Find the bucket!'}
              <span className="block sm:inline sm:ml-2">✅ {dumped.length}/{trashItems.length}</span>
            </div>
          </div>

          {/* Bucket (before pickup) */}
          {!bucketHeld && (
            <div className="absolute z-20 pointer-events-none" style={{ left: `${bucketPosRef.current.x}%`, top: `${bucketPosRef.current.y}%`, transform: 'translate(-50%, -50%)' }}>
              <div className="drop-shadow-lg"><BeachBucket /></div>
            </div>
          )}

          {/* Take-5 Trash Can */}
          <div className="absolute z-20 pointer-events-none" style={{ left: `${canPosRef.current.x}%`, top: `${canPosRef.current.y}%`, transform: 'translate(-50%, -60%)' }}>
            <div className="drop-shadow-lg"><TrashCan /></div>
          </div>

          {/* Trash Items */}
          {trashItems.map((item) => {
            const trashType = getTrashType(item.typeKey);
            if (carried.includes(item.id) || dumped.includes(item.id)) return null;
            const isCollecting = collecting[item.id];
            const pos = posRef.current[item.id] ?? { x: item.x, y: item.y };

            return (
              <div
                key={item.id}
                className="absolute pointer-events-none"
                style={{
                  left: `${pos.x}%`,
                  top: `${pos.y}%`,
                  transform: 'translate(-50%, -50%)',
                  zIndex: item.zIndex,
                }}
              >
                <div
                  className={isCollecting ? isCollecting : trashType.idleAnimation}
                  style={{ transform: `rotate(${item.rotation}deg)` }}
                >
                  <div className="drop-shadow-lg">
                    <TrashRenderer typeKey={item.typeKey} />
                  </div>
                </div>
              </div>
            );
          })}

          {/* Rescue animals */}
          {rescues.map(r => !r.saved && (
            <div
              key={r.id}
              className="absolute z-20 pointer-events-none"
              style={{ left: `${r.x}%`, top: `${r.y}%`, transform: 'translate(-50%, -50%)' }}
            >
              <div className="rescue-alert absolute -top-5 left-1/2 -translate-x-1/2 bg-red-500 text-white text-[10px] font-black rounded-full w-4 h-4 flex items-center justify-center shadow">!</div>
              <div className="drop-shadow-lg"><RescueSprite kind={r.kind} /></div>
            </div>
          ))}

          {/* Grab ring + label on nearest target */}
          {near && nearPos && (
            <div className="absolute pointer-events-none z-40" style={{ left: `${nearPos.x}%`, top: `${nearPos.y}%`, transform: 'translate(-50%, -50%)' }}>
              <div className="grab-ring" />
              <div className="absolute -top-7 left-1/2 -translate-x-1/2 bg-yellow-300 text-black text-[9px] sm:text-[10px] font-bold rounded px-1.5 py-0.5 whitespace-nowrap animate-bounce">
                {grabLabel}
              </div>
            </div>
          )}

          {/* Player */}
          <div
            className={`absolute z-30 pointer-events-none ${invulnerable ? 'player-hit' : ''}`}
            style={{
              left: `${p.x}%`,
              top: `${p.y}%`,
              transform: 'translate(-50%, -80%)',
            }}
          >
            <div style={{ transform: `scaleX(${p.facing})` }}>
              {p.swimming
                ? <SwimSprite hasBucket={bucketHeld} bucketFill={carried.length} />
                : <WalkSprite moving={p.moving} hasBucket={bucketHeld} bucketFill={carried.length} />}
            </div>
          </div>

          {/* Seagulls */}
          {gullsRef.current.map(g => (
            <div
              key={g.id}
              className="absolute z-40 pointer-events-none"
              style={{
                left: `${g.x}%`,
                top: `${g.y}%`,
                transform: `translate(-50%, -50%) scaleX(${g.dir})`,
              }}
            >
              <SeagullSprite />
            </div>
          ))}

          {/* Girl Scout Cameo */}
          {scoutActive && cameoHeads.length > 0 && (
            <div className="scout-runner absolute z-40 pointer-events-none" style={{ bottom: '8%' }}>
              <div className="speech-bubble">{LEVEL_FACTS[level - 1]}</div>
              <div className="h-24 sm:h-32 flex items-stretch -space-x-2">
                {cameoHeads.map(i => (
                  <BobbleScout key={i} headSrc={SCOUT_HEADS[i].src} uniform={SCOUT_HEADS[i].uniform} />
                ))}
              </div>
            </div>
          )}

          {/* Ripple Effects */}
          {ripples.map(r => (
            <div key={r.id} className="ripple" style={{ left: `${r.x}%`, top: `${r.y}%` }} />
          ))}

          {/* Sand Particles */}
          {sandParticles.map(pt => (
            <div
              key={pt.id}
              className="sand-particle"
              style={{
                left: `${pt.x}%`,
                top: `${pt.y}%`,
                '--dx': `${pt.dx}px`,
                '--dy': `${pt.dy}px`,
              } as React.CSSProperties}
            />
          ))}

          {/* Educational Fact Toast */}
          {showFact && (
            <div className="absolute bottom-24 sm:bottom-4 left-1/2 -translate-x-1/2 bg-black/70 text-white text-[10px] sm:text-sm rounded-lg px-3 py-2 max-w-xs sm:max-w-sm text-center backdrop-blur-sm z-50 animate-fade-in-up pointer-events-none">
              {showFact}
            </div>
          )}

          {/* Touch Controls */}
          {!complete && (
            <>
              <div className="absolute bottom-2 left-2 z-[45] grid grid-cols-3 gap-1 opacity-80" style={{ touchAction: 'none' }}>
                <div />
                <button className="dpad-btn" onPointerDown={dpadPress('up', true)} onPointerUp={dpadPress('up', false)} onPointerLeave={dpadPress('up', false)} onPointerCancel={dpadPress('up', false)} onClick={e => e.stopPropagation()} aria-label="Up">▲</button>
                <div />
                <button className="dpad-btn" onPointerDown={dpadPress('left', true)} onPointerUp={dpadPress('left', false)} onPointerLeave={dpadPress('left', false)} onPointerCancel={dpadPress('left', false)} onClick={e => e.stopPropagation()} aria-label="Left">◀</button>
                <button className="dpad-btn" onPointerDown={dpadPress('down', true)} onPointerUp={dpadPress('down', false)} onPointerLeave={dpadPress('down', false)} onPointerCancel={dpadPress('down', false)} onClick={e => e.stopPropagation()} aria-label="Down">▼</button>
                <button className="dpad-btn" onPointerDown={dpadPress('right', true)} onPointerUp={dpadPress('right', false)} onPointerLeave={dpadPress('right', false)} onPointerCancel={dpadPress('right', false)} onClick={e => e.stopPropagation()} aria-label="Right">▶</button>
              </div>
              <button
                className={`absolute bottom-3 right-3 z-[45] w-16 h-16 sm:w-20 sm:h-20 rounded-full font-black text-sm sm:text-base shadow-lg transition-transform ${
                  near !== null
                    ? 'bg-yellow-400 text-black scale-110 animate-pulse ring-4 ring-yellow-200'
                    : 'bg-white/30 text-white/80 backdrop-blur-sm'
                }`}
                style={{ touchAction: 'none' }}
                onPointerDown={(e) => { e.preventDefault(); grab(); }}
                onClick={e => e.stopPropagation()}
                aria-label="Grab"
              >
                {grabLabel ?? 'GRAB'}
              </button>
            </>
          )}

          {/* Level Complete Overlay */}
          {complete && (
            <div className="absolute inset-0 flex flex-col justify-center items-center bg-black/60 rounded-xl z-[60] transition-opacity">
              <p className="font-beach text-white text-3xl sm:text-4xl mb-2">Level {level} Complete!</p>
              <p className="text-yellow-300 text-lg sm:text-xl mb-4">Score: {score}</p>
              {level < 5 ? (
                <button
                  onClick={() => setLevel(level + 1)}
                  className="bg-yellow-400 text-black text-lg sm:text-xl font-bold px-6 py-3 rounded-full shadow-lg animate-pulse"
                >
                  Go to Level {level + 1}: {LEVELS[level].name}
                </button>
              ) : (
                <button
                  onClick={() => setLevel(6)}
                  className="bg-green-500 text-white text-lg sm:text-xl font-bold px-6 py-3 rounded-full shadow-lg animate-pulse"
                >
                  Real World Cleanup
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Desktop control hint */}
      {cfg && (
        <p className="text-center text-xs text-gray-500 mt-2 hidden sm:block">
          Move: arrow keys / WASD · Act: Space · Bucket first, then trash, then dump it in the Take-5 can!
        </p>
      )}

      {/* ===== Final CTA Screen ===== */}
      {level === 6 && (
        <div className="max-w-2xl mx-auto bg-gradient-to-b from-green-50 to-sky-50 shadow-xl rounded-xl p-6 sm:p-8 space-y-4 text-base sm:text-lg">
          <p className="font-beach text-2xl sm:text-3xl text-blue-600 text-center">You cleaned all 5 beaches! 🎉</p>
          <p className="font-beach text-2xl sm:text-3xl text-green-600 text-center">Final Score: {score}</p>

          <div className="bg-white rounded-lg p-4 shadow-sm border border-green-200">
            <p className="font-bold text-green-700 text-lg mb-1">Now Take 5 for real! 🖐️</p>
            <p>
              The <strong>Take-5</strong> campaign, started by Girl Scout Troop 4434 in Rockaway Beach, is simple:
              every time you leave the beach, take <strong>5 pieces of trash</strong> with you.
              Do your part to help the Girl Scouts keep our beaches clean!
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/poster.png" alt="The original Take 5 poster made by Girl Scout Troop 4434" className="w-full rounded-lg shadow-md" />
            <div className="space-y-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/troop.jpg" alt="Girl Scout Troop 4434" className="w-full rounded-lg shadow-md" />
              <p className="text-sm text-center text-gray-600">The original poster and the scouts of Troop 4434 who created Take-5!</p>
            </div>
          </div>

          <ul className="list-disc list-inside space-y-1">
            <li>Visit a local beach or park</li>
            <li>Pick up 5 pieces of litter before you leave</li>
            <li>Be safe — wear gloves and dispose or recycle properly!</li>
          </ul>

          <div className="space-y-2">
            <p className="font-semibold">Take-5 in the news:</p>
            <ul className="list-disc list-inside space-y-1">
              <li>
                <a href="https://www.youtube.com/watch?v=drDgV8ZYtTk" target="_blank" rel="noopener noreferrer" className="underline text-blue-600 font-semibold">Watch: Girl Scouts Teach About Take 5</a>
                {' '}— the troop&apos;s own video
              </li>
              <li>
                <a href="https://rockawaytimes.com/catch-a-wave-take-5/" target="_blank" rel="noopener noreferrer" className="underline text-blue-600">Rockaway Times: &ldquo;Catch A Wave, Take 5&rdquo;</a>
              </li>
              <li>
                <a href="https://www.rockawave.com/articles/happy-summer-from-girl-scout-troop-04434/" target="_blank" rel="noopener noreferrer" className="underline text-blue-600">The Wave: &ldquo;Happy Summer from Girl Scout Troop 04434&rdquo;</a>
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <p className="font-semibold">Keep helping our beaches:</p>
            <ul className="list-disc list-inside space-y-1">
              <li>
                <a href="https://www.jbrpc.org" target="_blank" rel="noopener noreferrer" className="underline text-blue-600 font-semibold">Jamaica Bay-Rockaway Parks Conservancy</a>
                {' '}— join a real cleanup right here in the Rockaways
              </li>
              <li>
                <a href="https://www.littoralsociety.org/" target="_blank" rel="noopener noreferrer" className="underline text-blue-600">American Littoral Society</a>
                {' '}— New York-based coastal cleanups and conservation
              </li>
              <li>
                <a href="https://www.take3.org/" target="_blank" rel="noopener noreferrer" className="underline text-blue-600">Take 3 for the Sea</a>
                {' '}— the worldwide movement that inspired taking trash with you
              </li>
              <li>
                <a href="https://oceanconservancy.org/trash-free-seas/" target="_blank" rel="noopener noreferrer" className="underline text-blue-600">Ocean Conservancy</a>
                {' '}— working toward trash-free seas
              </li>
            </ul>
          </div>

          <div className="flex justify-center">
            <button
              onClick={handleReplay}
              className="bg-blue-500 hover:bg-blue-600 text-white text-xl px-6 py-3 rounded-full shadow-lg transition"
            >
              Play Again
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
