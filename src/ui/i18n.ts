/**
 * Complete M2 localization dictionary (en, tr).
 */

import type { ListingTierId, ToolId, UpgradeId } from '../sim/economy';

export type Locale = 'en' | 'tr';

export interface Translations {
  title: string;
  openingLine: string;
  seaViewLabel: string;
  forSaleBadge: string;
  soldBadge: string;
  keptBadge: string;
  scrapLabel: string;
  tapHint: string;
  tapHintTouch: string;
  loading: string;
  settingsLabel: string;
  shopButton: string;
  shopShortLabel: string;
  shopTitle: string;
  shopClose: string;
  toolsHeading: string;
  passivesHeading: string;
  buyLabel: string;
  equipLabel: string;
  equippedLabel: string;
  ownedLabel: string;
  muteOn: string;
  muteOff: string;
  shakeOn: string;
  shakeOff: string;
  langToggle: string;
  consentPrompt: string;
  consentYes: string;
  consentNo: string;
  privacyLink: string;
  privacyTitle: string;
  privacyBody: string;
  statsOn: string;
  statsOff: string;
  weakSpotToast: string;
  collapseToast: (count: number, bonus: number) => string;
  styrofoamToast: string;
  copperPipeToast: (bonus: number) => string;
  dayLabel: (day: number) => string;
  nightLabel: (day: number) => string;
  workerCountLabel: (count: number) => string;
  confiscatedLabel: (seconds: number) => string;
  workerStrikeToast: (strike: 1 | 2 | 3, scrapLost: number) => string;
  workerArrivedToast: string;
  nightPatchToast: (count: number) => string;
  endingChoiceTitle: string;
  endingChoiceSub: (price: string) => string;
  sellButton: string;
  keepButton: string;
  soldTitle: string;
  soldBody: (price: string, time: string) => string;
  keptTitle: string;
  keptBody: (time: string) => string;
  fullGamePrompt: string;
  interestButton: string;
  interestSaved: string;
  playAgain: string;
  tiers: Record<ListingTierId, string>;
  tierQuips: Partial<Record<ListingTierId, string>>;
  toolNames: Record<ToolId, string>;
  shortToolNames: Record<ToolId, string>;
  toolDesc: Record<ToolId, string>;
  upgradeNames: Record<UpgradeId, string>;
  shortUpgradeNames: Record<UpgradeId, string>;
  upgradeDesc: Record<UpgradeId, string>;
}

const EN: Translations = {
  title: 'Partial Sea View',
  openingLine: 'They built a hotel in front of your sea view.',
  seaViewLabel: 'Sea View',
  forSaleBadge: 'FOR SALE',
  soldBadge: 'SOLD!',
  keptBadge: 'NOT FOR SALE',
  scrapLabel: 'Scrap',
  tapHint: 'Click or hold on the wall',
  tapHintTouch: 'Tap or hold on the wall',
  loading: 'Loading...',
  settingsLabel: 'Settings',
  shopButton: "Rıza's Hardware",
  shopShortLabel: 'Shop',
  shopTitle: "Rıza's Hardware",
  shopClose: 'Close',
  toolsHeading: 'Tools',
  passivesHeading: 'Upgrades',
  buyLabel: 'Buy',
  equipLabel: 'Equip',
  equippedLabel: 'Equipped',
  ownedLabel: 'Owned',
  muteOn: 'Sound Off',
  muteOff: 'Sound On',
  shakeOn: 'Shake Off',
  shakeOff: 'Shake On',
  langToggle: 'TR',
  consentPrompt: 'Allow anonymous play stats?',
  consentYes: 'Yes',
  consentNo: 'No',
  privacyLink: 'Privacy',
  privacyTitle: 'Privacy & Data',
  privacyBody:
    'Partial Sea View has no ads, no account login, and no cross-app tracking (no IDFA). Optional gameplay stats are anonymous and cookieless. Your settings stay only on your device.',
  statsOn: 'Stats On',
  statsOff: 'Stats Off',
  weakSpotToast: 'Weak spot!',
  collapseToast: (count, bonus) =>
    bonus > 0 ? `Chunk collapse! ${count} fell (+${bonus})` : `Chunk collapse! ${count} fell`,
  styrofoamToast: 'Contractor used styrofoam!',
  copperPipeToast: (bonus) => `Loose copper pipe! +${bonus} scrap`,
  dayLabel: (day) => `Day ${day}`,
  nightLabel: (day) => `Night ${day}...`,
  workerCountLabel: (count) => (count === 1 ? '1 worker' : `${count} workers`),
  confiscatedLabel: (s) => `Tool confiscated: ${s}s`,
  workerStrikeToast: (strike, scrapLost) =>
    strike === 1
      ? `Helmet TONK! -${scrapLost} scrap (-10%)`
      : strike === 2
        ? `Helmet TONK! -${scrapLost} scrap & tool confiscated 6s`
        : '3rd strike! Day ended early',
  workerArrivedToast: 'Site worker showed up to inspect!',
  nightPatchToast: (count) =>
    count > 0
      ? `Night: workers patched ${count} cheap bricks (2x scrap!)`
      : 'Night passed quietly',
  endingChoiceTitle: '100% Full Sea View',
  endingChoiceSub: (price) => `Estate agent updated the listing: ${price}`,
  sellButton: 'Sell the house',
  keepButton: "Don't sell. Drink your tea.",
  soldTitle: 'Sold!',
  soldBody: (price, time) =>
    `You sold the flat for ${price} in ${time}. The new owner is already complaining about the hotel next door.`,
  keptTitle: 'Tea time.',
  keptBody: (time) =>
    `Full sea view reclaimed in ${time}. The gulet passes quietly. Worth every brick.`,
  fullGamePrompt: 'The whole hotel is still standing. Want the full game?',
  interestButton: 'Want the full game?',
  interestSaved: 'Thanks! Interest recorded.',
  playAgain: 'Play Again',
  tiers: {
    no_sea_view: 'No sea view',
    partial_sea_view: 'Partial sea view',
    sea_view: 'Sea view',
    full_sea_view: 'Full sea view',
  },
  tierQuips: {
    partial_sea_view: 'Agent updated listing: "Peek of Aegean charm!"',
    sea_view: 'Agent deleted "cozy" and added "panoramic".',
    full_sea_view: 'Estate agent is crying tears of commission.',
  },
  toolNames: {
    hammer: 'Hammer',
    sledgehammer: 'Sledgehammer',
    jackhammer: 'Jackhammer',
  },
  shortToolNames: {
    hammer: 'Hammer',
    sledgehammer: 'Sledge',
    jackhammer: 'Jack',
  },
  toolDesc: {
    hammer: 'Starter brick breaker.',
    sledgehammer: 'Heavy swing, wide collapse.',
    jackhammer: 'Hold to chew through concrete.',
  },
  upgradeNames: {
    sledgehammer: 'Sledgehammer',
    jackhammer: 'Jackhammer',
    heavy_head: 'Heavy Head',
    salvage_bonus: 'Scrap Savvy',
  },
  shortUpgradeNames: {
    sledgehammer: 'Sledge',
    jackhammer: 'Jack',
    heavy_head: '+35%',
    salvage_bonus: '+50%',
  },
  upgradeDesc: {
    sledgehammer: 'Heavy swing, wide splash.',
    jackhammer: 'Fast hold-to-break power.',
    heavy_head: '+35% damage on all tools.',
    salvage_bonus: '+50% scrap & bigger weak spots.',
  },
};

const TR: Translations = {
  title: 'Kısmi Deniz Manzarası',
  openingLine: 'Deniz manzaranın önüne otel dikmişler.',
  seaViewLabel: 'Deniz Manzarası',
  forSaleBadge: 'SATILIK',
  soldBadge: 'SATILDI!',
  keptBadge: 'SATILIK DEĞİL',
  scrapLabel: 'Hurda',
  tapHint: 'Duvara tıkla veya basılı tut',
  tapHintTouch: 'Duvara dokun veya basılı tut',
  loading: 'Yükleniyor...',
  settingsLabel: 'Ayarlar',
  shopButton: 'Rıza Hırdavat',
  shopShortLabel: 'Dükkan',
  shopTitle: 'Rıza Hırdavat',
  shopClose: 'Kapat',
  toolsHeading: 'Aletler',
  passivesHeading: 'Geliştirmeler',
  buyLabel: 'Al',
  equipLabel: 'Kuşan',
  equippedLabel: 'Elde',
  ownedLabel: 'Alındı',
  muteOn: 'Ses Kapalı',
  muteOff: 'Ses Açık',
  shakeOn: 'Sarsıntı Kapalı',
  shakeOff: 'Sarsıntı Açık',
  langToggle: 'EN',
  consentPrompt: 'Anonim oyun istatistiklerine izin ver?',
  consentYes: 'Evet',
  consentNo: 'Hayır',
  privacyLink: 'Gizlilik',
  privacyTitle: 'Gizlilik ve Veri',
  privacyBody:
    'Kısmi Deniz Manzarası reklam, hesap girişi veya uygulamalar arası takip (IDFA) içermez. İsteğe bağlı oyun istatistikleri anonim ve çerezsizdir. Ayarların yalnızca cihazında saklanır.',
  statsOn: 'İst: Açık',
  statsOff: 'İst: Kapalı',
  weakSpotToast: 'Zayıf nokta!',
  collapseToast: (count, bonus) =>
    bonus > 0 ? `Blok çöktü! ${count} taş (+${bonus})` : `Blok çöktü! ${count} taş`,
  styrofoamToast: 'Müteahhit strafor doldurmuş!',
  copperPipeToast: (bonus) => `Bakır boru çıktı! +${bonus} hurda`,
  dayLabel: (day) => `Gün ${day}`,
  nightLabel: (day) => `Gece ${day}...`,
  workerCountLabel: (count) => `${count} işçi`,
  confiscatedLabel: (s) => `Alete el konuldu: ${s}sn`,
  workerStrikeToast: (strike, scrapLost) =>
    strike === 1
      ? `Kask TONK! -${scrapLost} hurda (-%10)`
      : strike === 2
        ? `Kask TONK! -${scrapLost} hurda & 6sn el koyma`
        : '3. ihlal! Gün erken bitti',
  workerArrivedToast: 'Şantiye işçisi hasarı incelemeye geldi!',
  nightPatchToast: (count) =>
    count > 0
      ? `Gece: işçiler ${count} ucuz tuğla yamadılar (2x hurda!)`
      : 'Gece sakin geçti',
  endingChoiceTitle: '%100 Tam Deniz Manzarası',
  endingChoiceSub: (price) => `Emlakçı ilanı güncelledi: ${price}`,
  sellButton: 'Evi sat',
  keepButton: 'Satma. Çayını iç.',
  soldTitle: 'Satıldı!',
  soldBody: (price, time) =>
    `Evi ${time} sürede ${price} fiyata sattın. Yeni sahip şimdiden yandaki otelden şikâyetçi.`,
  keptTitle: 'Çay vakti.',
  keptBody: (time) =>
    `Tam deniz manzarası ${time} sürede geri alındı. Gulet usulca geçiyor. Her tuğlaya değdi.`,
  fullGamePrompt: 'Koca otel hâlâ ayakta. Tam oyunu ister misin?',
  interestButton: 'Tam oyunu ister misin?',
  interestSaved: 'Teşekkürler! İlgin kaydedildi.',
  playAgain: 'Tekrar Oyna',
  tiers: {
    no_sea_view: 'Deniz manzarası yok',
    partial_sea_view: 'Kısmi deniz manzarası',
    sea_view: 'Deniz manzarası',
    full_sea_view: 'Tam deniz manzarası',
  },
  tierQuips: {
    partial_sea_view: 'Emlakçı ilanı güncelledi: "Ucundan Ege esintisi!"',
    sea_view: 'Emlakçı "şirin" kelimesini silip "panoramik" yazdı.',
    full_sea_view: 'Emlakçı komisyon sevincinden ağlıyor.',
  },
  toolNames: {
    hammer: 'Çekiç',
    sledgehammer: 'Balyoz',
    jackhammer: 'Hilti',
  },
  shortToolNames: {
    hammer: 'Çekiç',
    sledgehammer: 'Balyoz',
    jackhammer: 'Hilti',
  },
  toolDesc: {
    hammer: 'Başlangıç tuğla kırıcısı.',
    sledgehammer: 'Ağır darbe, geniş çökme.',
    jackhammer: 'Basılı tut, betonu dağıt.',
  },
  upgradeNames: {
    sledgehammer: 'Balyoz',
    jackhammer: 'Hilti',
    heavy_head: 'Ağır Başlık',
    salvage_bonus: 'Hurda Ustası',
  },
  shortUpgradeNames: {
    sledgehammer: 'Balyoz',
    jackhammer: 'Hilti',
    heavy_head: '+%35',
    salvage_bonus: '+%50',
  },
  upgradeDesc: {
    sledgehammer: 'Ağır darbe, geniş etki.',
    jackhammer: 'Hızlı, basılı tutarak kır.',
    heavy_head: 'Tüm aletlerde +%35 hasar.',
    salvage_bonus: '+%50 hurda ve güçlü zayıf nokta.',
  },
};

export function getTranslations(locale: Locale): Translations {
  return locale === 'tr' ? TR : EN;
}
