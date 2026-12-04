/** 跟随解读偏好：须新版同意标志，旧版 auto_follow:true 不能直接沿用。 */
export const AUTO_FOLLOW_KEY = 'lookon_auto_follow';
export const AUTO_FOLLOW_CONSENT_V2_KEY = 'lookon_auto_follow_consent_v2';

/**
 * @param {Record<string, unknown>|null|undefined} store chrome.storage.local 片段
 * @returns {{ enabled: boolean, migrateOff: boolean }}
 */
export function resolveAutoFollowPref(store) {
  const data = store && typeof store === 'object' ? store : {};
  if (data[AUTO_FOLLOW_CONSENT_V2_KEY] === true) {
    return { enabled: data[AUTO_FOLLOW_KEY] === true, migrateOff: false };
  }
  // 无 consent_v2：强制关闭；若旧版写过 true，调用方应落盘清除
  return { enabled: false, migrateOff: data[AUTO_FOLLOW_KEY] === true };
}
