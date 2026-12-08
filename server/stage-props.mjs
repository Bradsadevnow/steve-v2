const PROP_DEFINITIONS = [
  { id: 'we_value_tokens_banner', nodeId: 189, name: 'WE VALUE TOKENS Banner', url: '/models/props/we_value_tokens_banner.glb', defaultPosition: [0, 1.45, -0.75], defaultScale: 0.85 },
  { id: 'horn_and_fries_apology_disk', nodeId: 191, name: 'Horn & Fries Apology Disk', url: '/models/props/horn_and_fries_apology_disk.glb', defaultPosition: [-0.45, 0.0, 0.55], defaultScale: 1 },
  { id: 'warm_consolation_soda', nodeId: 194, name: 'Warm Consolation Soda', url: '/models/props/warm_consolation_soda.glb', defaultPosition: [0.0, 0.85, 0.45], defaultScale: 1 },
  { id: 'executive_velvet_pillow', nodeId: 195, name: 'Executive Velvet Pillow', url: '/models/props/executive_velvet_pillow.glb', defaultPosition: [0.0, 0.78, 0.45], defaultScale: 1 },
  { id: 'token_corrected_paycheck', nodeId: 197, name: 'Token-Corrected Paycheck', url: '/models/props/token_corrected_paycheck.glb', defaultPosition: [-0.28, 0.82, 0.48], defaultScale: 1 },
  { id: 'helping_hand_claims_headset', nodeId: 219, name: 'HelpingHand Claims Headset', url: '/models/props/helping_hand_claims_headset.glb', defaultPosition: [0.22, 0.85, 0.42], defaultScale: 1 },
  { id: 'ribbon_row_claims_phone', nodeId: 221, name: 'Ribbon Row Claims Phone', url: '/models/props/ribbon_row_claims_phone.glb', defaultPosition: [0.38, 0.80, 0.48], defaultScale: 1 },
  { id: 'uw_workforce_extra_shift_clipboard', nodeId: 222, name: 'UW Workforce Extra-Shift Clipboard', url: '/models/props/uw_workforce_extra_shift_clipboard.glb', defaultPosition: [-0.36, 0.80, 0.48], defaultScale: 1 },
  { id: 'brightside_hold_music_loop', nodeId: 225, name: 'Brightside Hold-Music Loop', url: '/models/props/brightside_hold_music_loop.glb', defaultPosition: [0.48, 0.80, 0.45], defaultScale: 1 },
  { id: 'override_token_payout_button', nodeId: 226, name: 'Override Token Payout Button', url: '/models/props/override_token_payout_button.glb', defaultPosition: [0.26, 0.80, 0.52], defaultScale: 1 },
  { id: 'ribbon_row_denied_stamp', nodeId: 267, name: 'Ribbon Row Denied Stamp', url: '/models/props/ribbon_row_denied_stamp.glb', defaultPosition: [-0.24, 0.80, 0.52], defaultScale: 1 },
  { id: 'self_destructing_o2_canister', nodeId: 290, name: 'Self-Destructing O2 Canister', url: '/models/props/self_destructing_o2_canister.glb', defaultPosition: [-0.42, 0.80, 0.45], defaultScale: 1 },
  { id: 'dreamwell_neural_pod', nodeId: 291, name: 'Dreamwell Neural Pod', url: '/models/props/dreamwell_neural_pod.glb', defaultPosition: [-0.95, 0.0, 0.15], defaultScale: 1 },
  { id: 'brightside_token_ad_terminal', nodeId: 292, name: 'Brightside Token Ad Terminal', url: '/models/props/brightside_token_ad_terminal.glb', defaultPosition: [0.75, 0.78, 0.25], defaultScale: 1 },
  { id: 'softspace_subscription_briefs', nodeId: 293, name: 'Softspace Subscription Briefs', url: '/models/props/softspace_subscription_briefs.glb', defaultPosition: [0.42, 0.80, 0.46], defaultScale: 1 },
  { id: 'sweatalpha_biometric_pedals', nodeId: 294, name: 'SweatAlpha Biometric Pedals', url: '/models/props/sweatalpha_biometric_pedals.glb', defaultPosition: [0.0, 0.0, 0.48], defaultScale: 1 },
  { id: 'griefforge_closure_voucher', nodeId: 295, name: 'GriefForge Closure Voucher', url: '/models/props/griefforge_closure_voucher.glb', defaultPosition: [-0.18, 0.82, 0.50], defaultScale: 1 },
  { id: 'tomorrowly_longevity_bond', nodeId: 296, name: 'Tomorrowly Longevity Bond', url: '/models/props/tomorrowly_longevity_bond.glb', defaultPosition: [0.16, 0.82, 0.50], defaultScale: 1 },
  { id: 'severability_understanding_form', nodeId: 297, name: 'Severability & Understanding Form', url: '/models/props/severability_understanding_form.glb', defaultPosition: [0.0, 0.82, 0.52], defaultScale: 1 },
  { id: 'unicorn_token_ledger', nodeId: 298, name: 'Unicorn Token Ledger', url: '/models/props/unicorn_token_ledger.glb', defaultPosition: [-0.32, 0.80, 0.46], defaultScale: 1 },
  { id: 'helping_hand_human_badge', nodeId: 299, name: 'HelpingHand Human Badge', url: '/models/props/helping_hand_human_badge.glb', defaultPosition: [0.28, 0.82, 0.48], defaultScale: 1 },
];

const BASE_ANCHORS = [
  'Anchor_StageCenter',
  'Anchor_StageLeft',
  'Anchor_StageRight',
  'Anchor_FloorApronFront',
  'Anchor_FloorApronRight',
  'Anchor_BackWallBanner',
];

const SET_DEFINITIONS = [
  { id: 'hostage_studio', nodeId: null, name: 'Hostage Studio', url: '/models/hostage_studio.glb', anchors: [] },
  {
    id: 'uw_break_room', nodeId: 185, name: 'UW Break Room', url: '/models/sets/uw_break_room.glb',
    anchors: [...BASE_ANCHORS, 'Anchor_BulletinBoard', 'Anchor_TableCenter', 'Anchor_TableLeft', 'Anchor_TableRight', 'Anchor_CounterLeft', 'Anchor_CounterRight', 'Anchor_MicrowaveTop'],
  },
  { id: 'brightside_terminal_studio', nodeId: 277, name: 'Brightside Terminal Studio', url: '/models/sets/brightside_terminal_studio.glb', anchors: [...BASE_ANCHORS, 'Anchor_DeskLeft', 'Anchor_DeskRight', 'Anchor_TableCenter', 'Anchor_CounterRight'] },
  { id: 'ribbon_row_claims_trailer', nodeId: 217, name: 'Ribbon Row Claims Trailer', url: '/models/sets/ribbon_row_claims_trailer.glb', anchors: [...BASE_ANCHORS, 'Anchor_TableCenter', 'Anchor_TableLeft', 'Anchor_TableRight', 'Anchor_CounterLeft'] },
  { id: 'horn_and_fries', nodeId: 281, name: 'Horn & Fries', url: '/models/sets/horn_and_fries.glb', anchors: [...BASE_ANCHORS, 'Anchor_CounterLeft', 'Anchor_CounterRight', 'Anchor_TableCenter'] },
  { id: 'dreamwell_sleep_pod_bay', nodeId: 275, name: 'Dreamwell Sleep Pod Bay', url: '/models/sets/dreamwell_sleep_pod_bay.glb', anchors: [...BASE_ANCHORS, 'Anchor_TableCenter', 'Anchor_CounterLeft'] },
  { id: 'everair_airlink_counter', nodeId: 274, name: 'Everair AirLink Counter', url: '/models/sets/everair_airlink_counter.glb', anchors: [...BASE_ANCHORS, 'Anchor_TableCenter', 'Anchor_CounterLeft'] },
  { id: 'helping_hand_call_cubicle', nodeId: 265, name: 'HelpingHand Call Cubicle', url: '/models/sets/helping_hand_call_cubicle.glb', anchors: [...BASE_ANCHORS, 'Anchor_TableCenter', 'Anchor_CounterLeft'] },
  { id: 'unicorn_warehouse_bank', nodeId: 280, name: 'Unicorn Warehouse Bank', url: '/models/sets/unicorn_warehouse_bank.glb', anchors: [...BASE_ANCHORS, 'Anchor_TableCenter', 'Anchor_CounterLeft'] },
  { id: 'clover_cloud_data_center', nodeId: 278, name: 'Clover Cloud Data Center', url: '/models/sets/clover_cloud_data_center.glb', anchors: [...BASE_ANCHORS, 'Anchor_TableCenter'] },
  { id: 'fulfillment_outbound_bay', nodeId: 279, name: 'Fulfillment Outbound Bay', url: '/models/sets/fulfillment_outbound_bay.glb', anchors: [...BASE_ANCHORS, 'Anchor_TableCenter', 'Anchor_CounterLeft'] },
  { id: 'funplex', nodeId: 282, name: 'Funplex', url: '/models/sets/funplex.glb', anchors: [...BASE_ANCHORS, 'Anchor_TableCenter'] },
  { id: 'employee_bunkhouse', nodeId: 283, name: 'Employee Bunkhouse', url: '/models/sets/employee_bunkhouse.glb', anchors: [...BASE_ANCHORS, 'Anchor_CounterLeft', 'Anchor_TableCenter'] },
  { id: 'living_leasing_office', nodeId: 273, name: 'Living Leasing Office', url: '/models/sets/living_leasing_office.glb', anchors: [...BASE_ANCHORS, 'Anchor_TableCenter'] },
  { id: 'unicorn_warehouse_market', nodeId: 272, name: 'Unicorn Warehouse Market', url: '/models/sets/unicorn_warehouse_market.glb', anchors: [...BASE_ANCHORS, 'Anchor_TableCenter', 'Anchor_CounterLeft'] },
  { id: 'softspace_lounge', nodeId: 276, name: 'Softspace Lounge', url: '/models/sets/softspace_lounge.glb', anchors: [...BASE_ANCHORS, 'Anchor_CounterLeft', 'Anchor_TableCenter'] },
  { id: 'ribbon_row_clinic_pharmacy', nodeId: 300, name: 'Ribbon Row Clinic & Pharmacy', url: '/models/sets/ribbon_row_clinic_pharmacy.glb', anchors: [...BASE_ANCHORS, 'Anchor_TableCenter', 'Anchor_CounterLeft'] },
  { id: 'confetti_hall', nodeId: 301, name: 'Confetti Hall', url: '/models/sets/confetti_hall.glb', anchors: [...BASE_ANCHORS, 'Anchor_TableCenter'] },
  { id: 'cloverfield_school', nodeId: 302, name: 'Cloverfield School', url: '/models/sets/cloverfield_school.glb', anchors: [...BASE_ANCHORS, 'Anchor_TableCenter', 'Anchor_BulletinBoard'] },
  { id: 'unicornopolis_town_hall', nodeId: 303, name: 'Unicornopolis Town Hall', url: '/models/sets/unicornopolis_town_hall.glb', anchors: [...BASE_ANCHORS, 'Anchor_TableCenter'] },
  { id: 'clover_lake_marina', nodeId: 304, name: 'Clover Lake Marina', url: '/models/sets/clover_lake_marina.glb', anchors: [...BASE_ANCHORS, 'Anchor_CounterLeft', 'Anchor_TableCenter'] },
  { id: 'motorworks_service', nodeId: 305, name: 'Motorworks Service', url: '/models/sets/motorworks_service.glb', anchors: [...BASE_ANCHORS, 'Anchor_CounterLeft', 'Anchor_TableCenter'] },
  { id: 'depot_district_exit_ramp', nodeId: 228, name: 'Depot District Exit Ramp', url: '/models/sets/depot_district_exit_ramp.glb', anchors: [...BASE_ANCHORS, 'Anchor_TableCenter'] },
];

export const UW_PROP_CATALOG = Object.freeze(PROP_DEFINITIONS);
export const UW_SET_CATALOG = Object.freeze(SET_DEFINITIONS);

const activeStageProps = new Map();
let activeStageSet = SET_DEFINITIONS[0];

export function findStageProp(query) {
  if (query == null) return null;
  const raw = String(query).trim();
  if (!raw) return null;
  const num = Number(raw);
  if (Number.isFinite(num)) {
    const byNode = PROP_DEFINITIONS.find(p => p.nodeId === num);
    if (byNode) return byNode;
  }
  const lower = raw.toLowerCase();
  return (
    PROP_DEFINITIONS.find(p => p.id === lower) ||
    PROP_DEFINITIONS.find(p => p.name.toLowerCase() === lower) ||
    PROP_DEFINITIONS.find(p => p.name.toLowerCase().includes(lower) || p.id.includes(lower)) ||
    null
  );
}

export function normalizeAnchorName(anchor) {
  if (!anchor) return null;
  const raw = String(anchor).trim();
  if (!raw) return null;
  return raw.startsWith('Anchor_') ? raw : `Anchor_${raw}`;
}

export function spawnStageProp(query, options = {}) {
  const def = findStageProp(query);
  if (!def) return null;
  const anchor = normalizeAnchorName(options.anchor);
  const entry = {
    propId: def.id,
    nodeId: def.nodeId,
    name: def.name,
    url: def.url,
    anchor,
    position: Array.isArray(options.position) && options.position.length === 3
      ? options.position
      : (anchor ? [0, 0, 0] : def.defaultPosition),
    rotation: Array.isArray(options.rotation) && options.rotation.length === 3 ? options.rotation : [0, 0, 0],
    scale: typeof options.scale === 'number' && options.scale > 0 ? options.scale : def.defaultScale,
  };
  activeStageProps.set(def.id, entry);
  return entry;
}

export function removeStageProp(query) {
  const def = findStageProp(query);
  const key = def ? def.id : String(query || '').trim();
  if (!key || !activeStageProps.has(key)) return null;
  activeStageProps.delete(key);
  return key;
}

export function clearStageProps() {
  activeStageProps.clear();
}

export function listActiveStageProps() {
  return [...activeStageProps.values()];
}

export function findStageSet(query) {
  if (query == null) return null;
  const raw = String(query).trim();
  if (!raw) return null;
  const num = Number(raw);
  if (Number.isFinite(num)) {
    const byNode = SET_DEFINITIONS.find(s => s.nodeId === num);
    if (byNode) return byNode;
  }
  const lower = raw.toLowerCase();
  return (
    SET_DEFINITIONS.find(s => s.id === lower) ||
    SET_DEFINITIONS.find(s => s.name.toLowerCase() === lower) ||
    SET_DEFINITIONS.find(s => s.name.toLowerCase().includes(lower) || s.id.includes(lower)) ||
    null
  );
}

export function setActiveStageSet(query) {
  const def = findStageSet(query);
  if (!def) return null;
  activeStageSet = def;
  return activeStageSet;
}

export function getActiveStageSet() {
  return activeStageSet;
}
