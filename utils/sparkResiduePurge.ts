import { DB } from './db';

/**
 * Spark（动态/社交）已整体下架，这里把它留在本机的残留数据一次性清掉：
 * - localStorage 里的马甲映射、用户 id 与两张图
 * - assets 表里的 `spark_user_bg` / `spark_social_profile`
 *
 * 备份的导出/导入里已经不再包含 `socialAppData`，所以清掉之后不会再有地方
 * 把它写回来。`sully_spark_purged_v1` 只是免去每次启动都白跑一遍删除。
 */
const PURGE_FLAG = 'sully_spark_purged_v1';
const SPARK_LOCAL_KEYS = ['spark_user_id', 'spark_char_handles', 'spark_user_bg', 'spark_social_profile'];
const SPARK_ASSET_IDS = ['spark_user_bg', 'spark_social_profile'];

export async function purgeSparkResidue(): Promise<void> {
    try {
        if (typeof localStorage === 'undefined') return;
        if (localStorage.getItem(PURGE_FLAG) === '1') return;
        for (const key of SPARK_LOCAL_KEYS) {
            try { localStorage.removeItem(key); } catch { /* 单个键失败不影响其它 */ }
        }
        for (const id of SPARK_ASSET_IDS) {
            try { await DB.deleteAsset(id); } catch { /* 本来就没有这条记录 */ }
        }
        try { localStorage.setItem(PURGE_FLAG, '1'); } catch { /* 存不下就下次再清 */ }
    } catch {
        // 清理是尽力而为：失败不应影响启动。
    }
}
