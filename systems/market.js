// 坊市 · market 系统（契约 §4.2）
// 价格 = 基础价 × 波动因子；因子 = 1 + 0.15*sin(2πt/6h + phase(key))。
// 纯时间函数（phase 由 fnv1a(key) 派生）：同一时刻同一价，离线重放一致，无结算状态。
// 拍卖行（B5）：v1.2 改内门身份解锁（sect rank≥2 = 筑基+贡献 2000，通常筑基后 0~2 天）；
//   出价 = sell × (0.7~1.8) 同式 sin 可复算（G3）；挂单 1 件（cap 5）；
//   onSettle 结算：bid≥挂价成交拿挂价 / until 到期退件。
// 灵象（v1.7，策划案 §3.3 P1）：每 6h 块 50% 概率 2h 买价事件（A 残丹 ±30% / B 某档 ×0.7 或 ×1.5）；
//   纯时间函数（rngStream(seed+1000003+blockNo) 固定序掷骰）→ G3 可复算、无状态；
//   只叠买价（price.buy ×= mult），sell 价/拍卖出价/auto 卖余量零影响。
(function (root, factory) {
  var api = factory();
  if (typeof window !== "undefined") { root.XGameMarket = api; }
  else { module.exports = api; }
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";
  var G = (typeof window !== "undefined") ? window.XGame : require("../core/core.js");
  var Sect = (typeof window !== "undefined") ? window.XGameSect : require("./sect.js");
  var Grotto = (typeof window !== "undefined") ? window.XGameGrotto : require("./grotto.js"); // v1.8 洞天（grotto.js 先加载）
  function T() { return (typeof globalThis !== "undefined" && globalThis.TABLES) || null; }

  function fnv1a(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  }
  function phase(key) { return (fnv1a(key) % 6283) / 6283 * Math.PI * 2; }

  function factor(key, t) {
    if (t == null) t = G.now();
    return 1 + 0.15 * Math.sin(2 * Math.PI * t / (6 * 3600e3) + phase(key));
  }

  // ---------- 灵象（v1.7 情绪事件，策划案 §3.3） ----------
  // 纯时间函数（相对日程，G1/G3）：blockNo = floor((t - s.t)/periodMs)，同一块内同一事件；
  //   相对创档时刻 → sim（s.t 固定）与离线重放完全确定，不随墙钟漂移。掷骰固定序 5 次：
  //   r0 有无(<chance) / r1 类型(A 残丹|B 某档) / r2 选档(B)或占位(A) / r3 倍率 / r4 块内起点。
  // 起点落在 blockStart + [0, period-dur)（dur 内必然结束），t 在 [start, start+dur) 外返回 null。
  var MOOD_SALT = 1000003; // 与炼丹 roll（+7）/拍卖 phase 体系错开的独立盐值
  // v1.53 H1-N4：按 6h 块（blockNo）记忆化——price() 每 tick ~98 次调用（49 物×买卖列 + auto 卖出循环），
  //   每次新建 rngStream 闭包 + 掷 5 次；moodInfo 是 (seed, s.t, blockNo) 的纯函数 → 同一块首次掷骰后缓存
  //   （含 null 结果），纯 memoization 不改算法、掷骰固定序 5 次照旧 → sim 零漂移。
  var _mCache = null;
  function moodInfo(t) {
    if (t == null) t = G.now();
    var s = G.save;
    if (!s) return null;
    var mc = T().mood;
    var rel = t - (s.t || 0);
    if (rel < 0) return null; // 创档前无事件
    var blockNo = Math.floor(rel / mc.periodMs);
    var ck = s.seed + ":" + (s.t || 0) + ":" + blockNo;
    if (_mCache && _mCache.k === ck) return _mCache.v;
    var rng = G.rngStream(s.seed + MOOD_SALT + blockNo);
    var v = null;
    if (rng() < mc.chance) { // r0 有无
      var typeA = rng() < 0.5; // r1 类型
      var rPick = rng(); // r2 选档(B)或占位(A)
      var rMult = rng(); // r3 倍率
      var rStart = rng(); // r4 块内起点
      var start = (s.t || 0) + blockNo * mc.periodMs + Math.floor(rStart * (mc.periodMs - mc.durMs));
      if (t >= start && t < start + mc.durMs) {
        v = { start: start, until: start + mc.durMs };
        if (typeA) {
          v.kind = "waste";
          v.mult = mc.waste.mults[Math.floor(rMult * mc.waste.mults.length) % mc.waste.mults.length];
        } else {
          v.kind = "tier";
          var tiers = mc.tier.tiers;
          v.tier = tiers[Math.floor(rPick * tiers.length) % tiers.length];
          v.mult = mc.tier.mults[Math.floor(rMult * mc.tier.mults.length) % mc.tier.mults.length];
        }
      }
    }
    _mCache = { k: ck, v: v };
    return v;
  }

  // 该物品买价事件倍率（无事件/不相关 = 1）
  function moodFactor(key, t) {
    var info = moodInfo(t);
    if (!info) return 1;
    if (info.kind === "waste") return key === "waste_juqi" ? info.mult : 1;
    var it = T().items[key];
    return it && it.tier === info.tier ? info.mult : 1;
  }

  // 买/卖价（buy=0 不可买：掉落物；sell=0 不可售：残丹只进盆）
  // 灵象只叠买价（v1.7）：buy = round(base × sin因子 × 灵象倍率)；sell 不动
  // t 可选（缺省 G.now()）：传 t = 该刻价格（sim 走 G.now 补丁 / smoke 按刻校验用）
  function price(key, t) {
    var it = T().items[key];
    if (!it) return null;
    var f = factor(key, t);
    var mf = moodFactor(key, t);
    return {
      buy: it.buy ? Math.round(it.buy * f * mf) : 0,
      sell: it.sell ? Math.round(it.sell * f) : 0,
      factor: f
    };
  }

  function buy(key, n) {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var it = T().items[key];
    if (!it || !it.buy) return { ok: false, reason: "不可购买" };
    n = Math.floor(n) || 0;
    if (n < 1) return { ok: false, reason: "数量需为正整数" };
    var cost = price(key).buy * n;
    if (s.money < cost) return { ok: false, reason: "灵石不足", cost: cost };
    s.money -= cost;
    s.inv[key] = (s.inv[key] || 0) + n;
    var bf = { money: -cost }; bf[key] = n;
    G.flow("market.buy", bf);
    G.saveNow();
    G.emit("money:change", null);
    return { ok: true, cost: cost };
  }

  // n=-1 表示全卖；副作用：inv/money 变更、rep 累计
  function sell(key, n) {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    var it = T().items[key];
    if (!it || !it.sell) return { ok: false, reason: "不可出售" };
    var have = s.inv[key] || 0;
    if (n === -1) n = have;
    n = Math.floor(n);
    if (n < 1) return { ok: false, reason: "无可卖", have: have };
    if (n > have) return { ok: false, reason: "物品不足", have: have };
    // 商阵（v1.7 批次E）：聚宝商阵卖价 ×1.08（直接读存档+表，不依赖 combat 模块——market 先加载）
    var fId = s.combat.formation, fCfg = fId ? T().formation[fId] : null;
    var fMult = fCfg && fCfg.kind === "sell" ? fCfg.mult : 1;
    // 聚金天赋（v1.8 批次G）×1.05：同构直读 save+表（避模块序）；洞天宝地（v1.8 批次H）×1.1：无时 =1
    var tMult = (s.flags && s.flags.reborn && s.flags.reborn.talents && s.flags.reborn.talents.jin) ? T().consts.talent.effects.jin : 1;
    var gain = Math.round(price(key).sell * fMult * tMult * Grotto.mult("sell") * n);
    s.inv[key] = have - n;
    if (s.inv[key] <= 0) delete s.inv[key];
    s.money += gain;
    s.market.rep += n;
    var sf = { money: gain }; sf[key] = -n;
    G.flow("market.sell", sf);
    G.saveNow();
    G.emit("money:change", null);
    return { ok: true, gain: gain, n: n };
  }

  // ---------- 拍卖行（v1.2：内门身份解锁；契约 §4.2 auctionPost） ----------
  var AUCTION_CAP = 5;   // 同时挂单上限
  var AUCTION_RANK = 2;  // 内门（tables.sect.ranks[2]：筑基+贡献 2000）

  function auctionUnlocked() {
    var s = G.save;
    if (!s) return false;
    return Sect.rank() >= AUCTION_RANK;
  }

  // 拍卖出价因子 0.7~1.8（sin 周期 6h，与坊市波动同 phase 体系，纯时间函数）
  function bidFactor(key, t) {
    if (t == null) t = G.now();
    return 0.7 + 1.1 * (1 + Math.sin(2 * Math.PI * t / (6 * 3600e3) + phase(key))) / 2;
  }

  // 当前拍卖出价（可复算；sell=0 不可售 → 0 无人出价）
  function keyBid(key, t) {
    var it = T().items[key];
    if (!it || !it.sell) return 0;
    return Math.round(it.sell * bidFactor(key, t));
  }

  // 挂单：扣 1 件入 market.auction（schema v1 既有字段）
  function auctionPost(key, price, untilMs) {
    var s = G.save;
    if (!s) return { ok: false, reason: "无存档" };
    if (!auctionUnlocked()) return { ok: false, reason: "拍卖行内门弟子后开启" };
    var it = T().items[key];
    if (!it || !it.sell) return { ok: false, reason: "不可挂拍" };
    price = Math.floor(price);
    if (!(price > 0)) return { ok: false, reason: "挂价须为正整数" };
    untilMs = Math.floor(untilMs);
    if (!(untilMs > G.now())) return { ok: false, reason: "期限须在未来" };
    if ((s.inv[key] || 0) < 1) return { ok: false, reason: "物品不足" };
    if (!s.market || !Array.isArray(s.market.auction)) s.market.auction = [];
    if (s.market.auction.length >= AUCTION_CAP) return { ok: false, reason: "挂单已满（" + AUCTION_CAP + "）" };
    s.inv[key]--;
    if (s.inv[key] <= 0) delete s.inv[key];
    s.market.auction.push({ item: key, price: price, until: untilMs });
    G.saveNow();
    return { ok: true, left: s.market.auction.length };
  }

  // 拍卖结算（onSettle 每趟跑）：now≥until 到期退件；bid(t)≥挂价成交（拿挂价）
  function auctionSettle() {
    var s = G.save;
    if (!s || !s.market || !s.market.auction || !s.market.auction.length) return null;
    var now = G.now();
    var sold = 0, expired = 0, gain = 0;
    s.market.auction = s.market.auction.filter(function (a) {
      var it = T().items[a.item];
      if (!it) return false; // 表缺失防御：直接清单不退款（数据错误不静默吞）
      if (now >= a.until) {
        s.inv[a.item] = (s.inv[a.item] || 0) + 1; // 到期未成交：退件回包
        expired++;
        return false;
      }
      if (keyBid(a.item, now) >= a.price) {
        s.money += a.price;
        s.market.rep += 1; // 成交计商誉（与 sell 同口径）
        G.flowItem("auction", "money", a.price);
        sold++;
        gain += a.price;
        return false;
      }
      return true; // 出价未达挂价：继续等待
    });
    if (!sold && !expired) return null;
    G.saveNow();
    if (sold) G.emit("money:change", null);
    return { sold: sold, expired: expired, gain: gain };
  }

  function onSettle() {
    var r = auctionSettle();
    return r ? { auction: r } : {};
  }

  var api = {
    price: price, factor: factor, buy: buy, sell: sell,
    moodInfo: moodInfo, moodFactor: moodFactor,
    AUCTION_CAP: AUCTION_CAP,
    auctionUnlocked: auctionUnlocked, keyBid: keyBid, auctionPost: auctionPost,
    onSettle: onSettle
  };
  G.reg("market", api);
  return api;
});
