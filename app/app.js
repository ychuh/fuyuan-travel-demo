/* ==========================================================================
   富元旅行社 團體報價與營運試算系統 - 前端計算與互動邏輯
   交觀甲第 5968 號｜宜蘭縣羅東鎮公正路 353 號 1 樓（羅東高中正對面）
   零外部執行期相依・全正體中文・無樣板圖示
   ========================================================================== */

(function () {
  'use strict';

  function fmtNTD(amount) {
    const n = Math.round(Number(amount) || 0);
    const sign = n < 0 ? '-' : '';
    return sign + 'NT$ ' + Math.abs(n).toLocaleString('zh-TW');
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(message) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.25s ease';
      setTimeout(() => toast.remove(), 260);
    }, 2800);
  }

  function copyToClipboard(text, successMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        () => showToast(successMsg || '已複製文字內容'),
        () => fallbackCopy(text, successMsg)
      );
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function fallbackCopy(text, successMsg) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast(successMsg || '已複製文字內容');
    } catch (_) {
      showToast('文字已備妥，可直接選取複製');
    }
    ta.remove();
  }

  /* ------------------------------------------------------------------------
     店內成員視角設定（2名聘僱員工 ＋ 老闆爸爸 ＋ 導遊兼IT哥哥）
     ------------------------------------------------------------------------ */
  const TEAM_ROLES = {
    accounting: {
      badge: '會計兼 OP（聘僱專職）',
      desc: '完整顯示前端表面團費毛利、甲種機票開票退佣、日本當地飯店餐廳回扣與門市證照代辦收入，便於逐團核對真實損益。',
      actionLabel: '查看單團成本與退佣明細',
      targetTab: 'quote',
      privacyShield: false
    },
    op: {
      badge: 'OP 兼行政（聘僱專職）',
      desc: '於 3 至 5 分鐘內完成每日行程排單、車資領隊攤提與公會 A/B 雙方案報價，並將門市護照收件與 LINE 詢價整理建檔。',
      actionLabel: '前往團體報價試算',
      targetTab: 'quote',
      privacyShield: false
    },
    boss: {
      badge: '老闆營運總覽與提案（爸爸）',
      desc: '已自動開啟客戶防窺遮罩，隱藏內部成本與退佣欄位，方便持平板向商業公會理事長展示 A/B 雙方案並參考最低守住底價。',
      actionLabel: '開啟議價底線試算',
      targetTab: 'negotiate',
      privacyShield: true
    },
    itguide: {
      badge: '導遊兼 IT（哥哥）',
      desc: '帶日本團期間可直接核對當地餐宿品質與退佣金額；日常營運與官網系統統一固定於本機或雲端埠號 8899 單檔維護。',
      actionLabel: '查看近期出團進度',
      targetTab: 'radar',
      privacyShield: false
    }
  };

  /* ------------------------------------------------------------------------
     1. 營運總覽與年度毛利基準資料
     ------------------------------------------------------------------------ */
  // 各月毛利預估（單位：萬元；合計 = 862.0 萬）
  // tour = 自組團體表面毛利, rebate = 機票與日本當地退佣回扣, counter = 門市護照簽證與自由行機票代訂
  const MONTHLY_PROFIT_DATA = [
    { m: '1月', tour: 40, rebate: 17, counter: 11, note: '寒假前夕學生與家長辦理護照高峰、日本東北雪景溫泉團' },
    { m: '2月', tour: 52, rebate: 22, counter: 10, note: '農曆春節家庭 6 至 10 人日本九州與沖繩包車出遊' },
    { m: '3月', tour: 44, rebate: 18, counter: 12, note: '宜蘭商業公會春季考察團、日本早春賞櫻機票開票退佣' },
    { m: '4月', tour: 47, rebate: 20, counter: 11, note: '立山黑部開山團體、春季自由行機票與日本包車代訂' },
    { m: '5月', tour: 38, rebate: 15, counter: 13, note: '母親節孝親溫泉團、暑期前門市護照換發收件增加' },
    { m: '6月', tour: 35, rebate: 14, counter: 15, note: '羅東高中畢業季與教職員暑期出國證照、機票代辦旺月' },
    { m: '7月', tour: 42, rebate: 17, counter: 14, note: '暑假三代同堂日本二三線城市與越南峴港渡假小包團' },
    { m: '8月', tour: 39, rebate: 16, counter: 12, note: '暑假家庭包車私旅、大陸張家界無購物電梯慢遊團' },
    { m: '9月', tour: 37, rebate: 15, counter: 11, note: '農會與社團秋季平日考察團、賞楓季前夕早鳥收訂' },
    { m: '10月', tour: 49.5, rebate: 17.5, counter: 7.8, note: '日本東北與九州賞楓旺季，單月綜合毛利約 74.8 萬' },
    { m: '11月', tour: 48, rebate: 19, counter: 10, note: '日本晚楓溫泉團、公會年度預算消化考察包團' },
    { m: '12月', tour: 41.5, rebate: 16.5, counter: 12.2, note: '企業歲末獎勵旅遊、寒假春節證照代辦收件' }
  ];

  const BUSINESS_STREAMS = [
    {
      name: '主力來源一：日本秘境小包團、固定出發團與宜蘭公會包團（前端團費毛利）',
      routes: '東北／九州／北陸／四國溫泉慢旅、6至12人孝親小包團、公會 A/B 雙方案包團',
      annualProfit: 4973760,
      share: 58.2,
      note: '自組 84 團・表面毛利 10% ~ 18%'
    },
    {
      name: '主力來源二：甲種機票後退佣與日本飯店餐廳回扣（後端同業利潤）',
      routes: '航空公司團體票後退佣、日本溫泉旅館與當地餐廳團體退佣結算',
      annualProfit: 1945080,
      share: 22.7,
      note: '平均提升單團綜合毛利約 4% ~ 6.5%'
    },
    {
      name: '主力來源三：羅東高中對面門市與官網證照代辦、自由行機票與同業代售',
      routes: '護照 $1,600(賺$300)、台胞證 $1,650(賺$400)、越簽 $1,350(賺$500)、機票與代售退佣',
      annualProfit: 1634400,
      share: 19.1,
      note: '日常穩定現金收入並自然累積團客名單'
    }
  ];

  /* ------------------------------------------------------------------------
     2. 各路線成本與退佣資料庫（貼合台灣甲種同業實務價格）
     ------------------------------------------------------------------------ */
  const DESTINATIONS = {
    tohoku: {
      id: 'tohoku',
      title: '日本東北奧入瀨溪・百選溫泉慢旅',
      regionType: 'japan',
      defaultDays: 5,
      defaultPax: 16,
      defaultMargin: 13.5,
      airlineRebatePerPax: 800,
      defaultLocalRebatePerPax: 1400,
      transportName: '桃園—仙台來回團體機票（含兩地稅金，另享甲種開票退佣 $800/人）',
      transportCost: 12800,
      hotelDaily: { standard: 1950, deluxe: 2550, luxury: 4100 },
      mealTicketDaily: 980,
      localVehicleDaily: { van: 11500, midBus: 16800, bigBus: 22500 },
      leaderFixedCost: 13500,
      leaderDailyWage: 1600,
      dailyTip: 300,
      noShopDailySurcharge: 160,
      insuranceAdmin: 550,
      luodongShuttleTable: { van: 6800, midBus: 14500, bigBus: 21000 },
      daysTemplate: [
        {
          title: '羅東公正路門市專車出發 — 桃園機場直飛仙台 — 松島灣遊覽船 — 溫泉飯店',
          desc: '於羅東高中正對面富元門市集合搭專車直上國道五號前往桃園機場，省去轉乘國道客運與機捷搬運行李的不便。抵達仙台後搭乘大型遊船欣賞松島海灣景致。',
          meals: '早餐：機上簡餐 ／ 午餐：仙台炭烤牛舌或海鮮御膳 ／ 晚餐：溫泉飯店會席料理',
          hotel: '松島大觀莊 或 仙台皇家花園溫泉飯店',
          walk: '平緩路線・約 3,800 步'
        },
        {
          title: '平泉中尊寺參道漫步 — 嚴美溪峽谷郭公糰子 — 花卷百選溫泉鄉',
          desc: '前往東北世界遺產中尊寺，沿途林蔭平緩；午後造訪嚴美溪品嚐溪谷吊籃糰子與熱茶，約下午四點半即入住花卷溫泉區，保留充裕泡湯與休息時間。',
          meals: '早餐：飯店內用 ／ 午餐：岩手前澤牛陶板御膳 ／ 晚餐：溫泉百匯自助晚宴',
          hotel: '花卷溫泉 佳松園 或 千秋閣（優先安排近電梯洋室房）',
          walk: '林間慢行・約 5,000 步'
        },
        {
          title: '奧入瀨溪流平緩木棧道（專車隨行接駁）— 十和田湖畔 — 青森溫泉宿',
          desc: '挑選奧入瀨溪流石戶至雲井瀑布最平坦好走的路段散步賞景，巴士於前後定點待命，長輩隨時可上車歇息；午後順遊十和田湖。',
          meals: '早餐：飯店內用 ／ 午餐：十和田湖姬鱒釜飯料理 ／ 晚餐：青森鄉土料理晚宴',
          hotel: '星野集團青森屋 或 淺蟲溫泉南部屋海扇閣',
          walk: '平面棧道・約 5,200 步'
        },
        {
          title: '青森觀光果園採果體驗 — 角館武家屋敷古街 — 東北名產伴手館 — 仙台市區',
          desc: '安排低矮蘋果樹園區體驗現採鮮果，漫步角館黑牆古街感受藩政時代風貌，順遊當地名產館選購伴手禮（無強迫推銷藥妝店），傍晚返回仙台。',
          meals: '早餐：飯店內用 ／ 午餐：秋田比內地雞親子御膳 ／ 晚餐：日式和牛涮涮鍋',
          hotel: '仙台大都會飯店 或 仙台威斯汀飯店',
          walk: '市區漫步・約 4,600 步'
        },
        {
          title: '仙台朝市自由巡禮 — 仙台空港直飛桃園 — 專車接返宜蘭羅東門市',
          desc: '早餐後悠閒整理行裝前往仙台機場搭機返台，桃園機場出關後由宜蘭專車直接載返羅東公正路門市。',
          meals: '早餐：飯店內用 ／ 午餐：機上餐點 ／ 晚餐：返抵溫暖的家',
          hotel: '溫暖的家',
          walk: '輕鬆返程・約 3,000 步'
        }
      ]
    },

    kyushu: {
      id: 'kyushu',
      title: '日本九州由布院・高千穗峽孝親慢旅',
      regionType: 'japan',
      defaultDays: 5,
      defaultPax: 6,
      defaultMargin: 16.5,
      airlineRebatePerPax: 700,
      defaultLocalRebatePerPax: 1200,
      transportName: '桃園—福岡來回機票（飛行約 2.2 小時，另享開票退佣 $700/人）',
      transportCost: 11500,
      hotelDaily: { standard: 1900, deluxe: 2500, luxury: 3950 },
      mealTicketDaily: 950,
      localVehicleDaily: { van: 9800, midBus: 15800, bigBus: 21200 },
      leaderFixedCost: 12500,
      leaderDailyWage: 1600,
      dailyTip: 300,
      noShopDailySurcharge: 150,
      insuranceAdmin: 550,
      luodongShuttleTable: { van: 6800, midBus: 14500, bigBus: 21000 },
      daysTemplate: [
        {
          title: '羅東專車接送桃園機場 — 直飛福岡 — 太宰府天滿宮表參道 — 溫泉飯店',
          desc: '航程僅兩小時出頭，適合長輩輕鬆出遊。抵達福岡後前往太宰府品嚐現烤梅枝餅，傍晚入住溫泉飯店。',
          meals: '早餐：機上簡餐 ／ 午餐：博多水炊雞肉鍋 ／ 晚餐：溫泉會席料理',
          hotel: '日田溫泉龜山亭 或 福岡日航大飯店',
          walk: '平緩參道・約 4,000 步'
        },
        {
          title: '由布院之森觀光列車體驗（大件行李專車直送）— 金鱗湖畔散步 — 由布院溫泉',
          desc: '代訂九州人氣木質觀光列車，行李由包車直接送往旅館，貴賓空手搭火車欣賞田園山色，漫步湯之坪街道與金鱗湖。',
          meals: '早餐：飯店內用 ／ 午餐：由布院豐後牛釜飯 ／ 晚餐：溫泉旅館懷石料理',
          hotel: '由布院山水館 或 御宿仙壽',
          walk: '湖畔慢行・約 4,800 步'
        },
        {
          title: '高千穗峽谷景觀或別府海地獄庭園足湯 — 阿蘇草原 — 別府灣海景溫泉',
          desc: '深入自由行大眾交通較不便的九州山海景點，安排無階梯障礙的庭園步道與天然溫泉足湯。',
          meals: '早餐：飯店內用 ／ 午餐：鄉土烤魚風味御膳 ／ 晚餐：別府灣海鮮百匯',
          hotel: '別府杉乃井溫泉渡假村',
          walk: '園區平緩・約 4,300 步'
        },
        {
          title: '柳川搖櫓扁舟遊河 — 福岡市區伴手禮選購 — 博多精品飯店',
          desc: '搭乘傳統搖櫓船聽船夫吟唱民謠，免步行即可飽覽水鄉柳岸風光；下午返回福岡市區自由採買九州名產。',
          meals: '早餐：飯店內用 ／ 午餐：柳川百年老店蒸籠鰻魚飯 ／ 晚餐：博多海鮮鍋物',
          hotel: '福岡大倉飯店 或 博多東急卓越大飯店',
          walk: '乘船輕鬆・約 4,100 步'
        },
        {
          title: '福岡國際機場 — 直飛桃園機場 — 專車送返宜蘭羅東',
          desc: '福岡機場距離市區僅約 15 分鐘車程，不必清早趕車，返抵桃園後由專車接回宜蘭。',
          meals: '早餐：飯店內用 ／ 午餐：機上餐點 ／ 晚餐：返抵溫暖的家',
          hotel: '溫暖的家',
          walk: '輕鬆返家・約 2,800 步'
        }
      ]
    },

    guild_hokuriku: {
      id: 'guild_hokuriku',
      title: '日本北陸合掌村・加賀屋公會考察',
      regionType: 'japan',
      defaultDays: 5,
      defaultPax: 32,
      defaultMargin: 12.5,
      airlineRebatePerPax: 850,
      defaultLocalRebatePerPax: 1600,
      transportName: '桃園—小松／名古屋團體機票（公會專案艙等，開票退佣 $850/人）',
      transportCost: 13400,
      hotelDaily: { standard: 2250, deluxe: 3250, luxury: 5100 },
      mealTicketDaily: 1180,
      localVehicleDaily: { van: 11800, midBus: 17500, bigBus: 23500 },
      leaderFixedCost: 14000,
      leaderDailyWage: 1700,
      dailyTip: 300,
      noShopDailySurcharge: 140,
      insuranceAdmin: 580,
      luodongShuttleTable: { van: 6800, midBus: 14500, bigBus: 21000 },
      daysTemplate: [
        {
          title: '羅東專車集合出發 — 直飛北陸小松空港 — 金澤兼六園 — 加賀溫泉鄉聯誼晚宴',
          desc: '針對宜蘭各商業同業公會與企業包團規劃，首晚安排溫泉旅館獨立宴會廳包廂進行公會聯誼晚宴。',
          meals: '早餐：機上餐點 ／ 午餐：金澤加賀旬味御膳 ／ 晚餐：溫泉旅館宴會廳包廂會席',
          hotel: '和倉溫泉加賀屋（A案）或 山代溫泉琉璃光（B案）',
          walk: '名園平緩・約 4,200 步'
        },
        {
          title: '世界遺產白川鄉合掌村聚落 — 飛驒高山上三之町古街 — 奧飛驒溫泉',
          desc: '大型遊覽車停靠平面專用停車場，輕鬆步行進入合掌村參觀；午後漫步高山古街品嚐飛驒牛與清酒酒造。',
          meals: '早餐：飯店內用 ／ 午餐：飛驒牛朴葉味噌御膳 ／ 晚餐：溫泉懷石料理',
          hotel: '高山綠色飯店 或 燒岳花園溫泉飯店',
          walk: '古街漫步・約 4,900 步'
        },
        {
          title: '新穗高雙層高空纜車觀景台 — 上高地大正池湖畔 — 長野溫泉宿',
          desc: '搭乘雙層纜車登頂瞭望北阿爾卑斯山連峰，於觀景台拍攝公會團體紀念合照。',
          meals: '早餐：飯店內用 ／ 午餐：信州蕎麥山菜御膳 ／ 晚餐：信州和牛會席料理',
          hotel: '長野大都會飯店 或 松代皇家溫泉飯店',
          walk: '纜車代步・約 4,500 步'
        },
        {
          title: '金澤金箔工藝館參觀 — 東茶屋街文化考察 — 北陸伴手禮選購',
          desc: '安排金箔工藝見學與茶屋街參訪，下午預留充裕購物時間供理監事與眷屬選購紀念品。',
          meals: '早餐：飯店內用 ／ 午餐：近江町海鮮壽司御膳 ／ 晚餐：金澤主廚慶功晚宴',
          hotel: '金澤日航飯店 或 金澤東急大飯店',
          walk: '市區舒適・約 4,700 步'
        },
        {
          title: '小松空港直飛桃園 — 遊覽車接返宜蘭羅東（車上備妥點心餐盒）',
          desc: '搭機返抵桃園機場後由大型遊覽車直接送回羅東，圓滿完成公會年度考察行程。',
          meals: '早餐：飯店內用 ／ 午餐：機上餐點 ／ 晚餐：宜蘭返程精緻餐盒',
          hotel: '溫暖的家',
          walk: '輕鬆返程・約 2,900 步'
        }
      ]
    },

    danang: {
      id: 'danang',
      title: '越南峴港會安古鎮・五星渡假小包團',
      regionType: 'sea',
      defaultDays: 5,
      defaultPax: 10,
      defaultMargin: 15.0,
      airlineRebatePerPax: 650,
      defaultLocalRebatePerPax: 900,
      transportName: '桃園—峴港直飛來回機票（含電子簽證辦理與開票退佣 $650/人）',
      transportCost: 9600,
      hotelDaily: { standard: 1350, deluxe: 1850, luxury: 3100 },
      mealTicketDaily: 880,
      localVehicleDaily: { van: 4200, midBus: 6200, bigBus: 8800 },
      leaderFixedCost: 10500,
      leaderDailyWage: 1500,
      dailyTip: 300,
      noShopDailySurcharge: 160,
      insuranceAdmin: 520,
      luodongShuttleTable: { van: 6800, midBus: 14500, bigBus: 21000 },
      daysTemplate: [
        {
          title: '羅東專車出發桃園機場 — 直飛峴港 — 美溪沙灘海景午茶 — 五星海濱渡假村',
          desc: '航程僅約 2.5 小時，抵達後直接入住海濱五星渡假村並享用越式下午茶。',
          meals: '早餐：機上簡餐 ／ 午餐：越式春捲河粉御膳 ／ 晚餐：海景海鮮合菜',
          hotel: '峴港五星 Pullman 或 Furama 海濱渡假村',
          walk: '渡假慢活・約 3,400 步'
        },
        {
          title: '迦南島水椰林竹籃船體驗 — 會安古鎮燈籠夜景（含園區電瓶車接駁）',
          desc: '搭乘傳統竹籃船欣賞水上風光，傍晚搭電瓶車進入會安古鎮體驗放水燈。',
          meals: '早餐：飯店百匯 ／ 午餐：螃蟹火鍋風味餐 ／ 晚餐：會安古宅越法料理',
          hotel: '峴港五星海濱渡假村（連住免收行李）',
          walk: '電瓶車輔助・約 4,400 步'
        },
        {
          title: '巴拿山高空纜車 — 黃金佛手橋 — 60 分鐘越式舒壓按摩',
          desc: '搭乘纜車直達巴拿山法式山城避暑賞景，下山安排越式按摩舒緩旅途疲勞。',
          meals: '早餐：飯店百匯 ／ 午餐：山上自助百匯 ／ 晚餐：龍蝦海鮮蒸汽鍋',
          hotel: '峴港五星海濱渡假村',
          walk: '纜車代步・約 5,000 步'
        },
        {
          title: '山茶半島靈應寺 — 峴港粉紅教堂 — 韓江夜遊船欣賞龍橋夜景',
          desc: '上午參訪靈應寺觀音像，午後自由使用渡假村設施，晚間搭船夜遊韓江。',
          meals: '早餐：飯店百匯 ／ 午餐：越式私房合菜 ／ 晚餐：五星飯店晚宴',
          hotel: '峴港五星海濱渡假村',
          walk: '平緩慢遊・約 3,800 步'
        },
        {
          title: '渡假村悠閒早餐 — 峴港機場直飛桃園 — 專車接返宜蘭羅東',
          desc: '全程不安排乳膠、珠寶等購物站，輕鬆搭機返台並搭專車返回宜蘭。',
          meals: '早餐：飯店百匯 ／ 午餐：機上餐點 ／ 晚餐：返抵溫暖的家',
          hotel: '溫暖的家',
          walk: '輕鬆返程・約 2,600 步'
        }
      ]
    },

    zhangjiajie: {
      id: 'zhangjiajie',
      title: '大陸張家界天門山・百龍電梯無購物',
      regionType: 'mainland',
      defaultDays: 6,
      defaultPax: 16,
      defaultMargin: 15.0,
      airlineRebatePerPax: 750,
      defaultLocalRebatePerPax: 1100,
      transportName: '桃園—長沙／張家界來回機票（含台胞證代辦與開票退佣 $750/人）',
      transportCost: 10200,
      hotelDaily: { standard: 1300, deluxe: 1850, luxury: 3100 },
      mealTicketDaily: 920,
      localVehicleDaily: { van: 4800, midBus: 6800, bigBus: 9600 },
      leaderFixedCost: 11000,
      leaderDailyWage: 1500,
      dailyTip: 300,
      noShopDailySurcharge: 180,
      insuranceAdmin: 550,
      luodongShuttleTable: { van: 6800, midBus: 14500, bigBus: 21000 },
      daysTemplate: [
        {
          title: '羅東專車直達桃機 — 直飛長沙／張家界 — 入住五星酒店休息',
          desc: '門市代辦妥台胞證，當地全程採用三排座寬敞保母巴士接駁。',
          meals: '早餐：機上簡餐 ／ 午餐：湘式清淡改良合菜 ／ 晚餐：酒店迎賓合菜',
          hotel: '張家界皇冠假日 或 鉑爾曼五星酒店',
          walk: '輕鬆入住・約 3,000 步'
        },
        {
          title: '天門山國家森林公園（全程高山纜車＋穿山自動手扶梯上下）',
          desc: '包含穿山手扶梯票券，長輩不必攀爬陡峭石階即可輕鬆觀賞天門洞景觀。',
          meals: '早餐：飯店百匯 ／ 午餐：山珍燉雞養生宴 ／ 晚餐：土家風味合菜',
          hotel: '武陵源鉑爾曼五星酒店',
          walk: '手扶梯纜車・約 4,500 步'
        },
        {
          title: '百龍觀光電梯快速通道登袁家界 — 天子山景區纜車下山',
          desc: '安排快速通道免久候排隊，搭乘戶外觀光電梯直上山頂欣賞砂岩峰林。',
          meals: '早餐：飯店百匯 ／ 午餐：景區包廂合菜 ／ 晚餐：鱘龍魚滋補宴',
          hotel: '武陵源鉑爾曼五星酒店（連住）',
          walk: '電梯輔助・約 4,800 步'
        },
        {
          title: '十里畫廊觀光小火車來回 — 金鞭溪平面步道 — 大峽谷玻璃橋',
          desc: '十里畫廊雙程搭乘小火車代步，金鞭溪僅散步平坦石板路段。',
          meals: '早餐：飯店百匯 ／ 午餐：湘西風味合菜 ／ 晚餐：酒店自助晚餐',
          hotel: '張家界皇冠假日酒店',
          walk: '小火車代步・約 4,300 步'
        },
        {
          title: '鳳凰古城沱江遊船 — 高鐵一等／商務座返回長沙',
          desc: '搭乘高鐵平穩返回長沙市區，免除長途公路拉車辛勞。',
          meals: '早餐：飯店百匯 ／ 午餐：古城風味料理 ／ 晚餐：長沙百年老店合菜',
          hotel: '長沙君悅 或 尼依格羅五星酒店',
          walk: '遊船高鐵・約 4,400 步'
        },
        {
          title: '橘子洲頭電瓶車巡禮 — 長沙直飛桃園 — 專車送返宜蘭羅東',
          desc: '全程不進中藥、茶葉、玉器購物店，搭機返台後專車送回羅東。',
          meals: '早餐：飯店百匯 ／ 午餐：機上餐點 ／ 晚餐：返抵溫暖的家',
          hotel: '溫暖的家',
          walk: '輕鬆返家・約 3,100 步'
        }
      ]
    },

    alishan: {
      id: 'alishan',
      title: '阿里山森林鐵道・日月潭樂齡慢遊',
      regionType: 'domestic',
      defaultDays: 3,
      defaultPax: 16,
      defaultMargin: 15.0,
      airlineRebatePerPax: 200,
      defaultLocalRebatePerPax: 400,
      transportName: '台灣高鐵南港—嘉義來回標準對號座（敬老票差額依實退還）',
      transportCost: 2200,
      hotelDaily: { standard: 1800, deluxe: 2650, luxury: 4300 },
      mealTicketDaily: 980,
      localVehicleDaily: { van: 7200, midBus: 10800, bigBus: 14500 },
      leaderFixedCost: 2200,
      leaderDailyWage: 1800,
      dailyTip: 150,
      noShopDailySurcharge: 0,
      insuranceAdmin: 320,
      luodongShuttleTable: { van: 5200, midBus: 8800, bigBus: 12500 },
      daysTemplate: [
        {
          title: '羅東門市專車接往南港高鐵站 — 高鐵抵嘉義 — 奮起湖老街 — 入住阿里山園區',
          desc: '羅東搭專車經雪隧直達南港搭高鐵，省去西部國道塞車勞頓，當晚直接住宿阿里山森林遊樂區內。',
          meals: '早餐：羅東早點餐盒 ／ 午餐：奮起湖鐵路便當 ／ 晚餐：高山養生合菜',
          hotel: '阿里山賓館（現代館電梯房）或 阿里山英迪格酒店',
          walk: '園區遊園車輔助・約 4,100 步'
        },
        {
          title: '阿里山森林小火車（沼平至神木下坡順行）— 新中橫景觀 — 日月潭湖景溫泉宿',
          desc: '採用搭小火車上山、沿平緩木棧道下坡看神木的省力走法，午後前往日月潭入住湖景飯店。',
          meals: '早餐：飯店百匯 ／ 午餐：信義鄉風味桌菜 ／ 晚餐：日月潭主廚合菜',
          hotel: '日月潭雲品溫泉酒店 或 承億文旅潭日月',
          walk: '下坡省力・約 4,600 步'
        },
        {
          title: '日月潭私人包艇遊湖 — 向山平面落羽松步道 — 台中高鐵接專車返抵羅東',
          desc: '安排獨立包艇遊覽日月潭免排隊候船，散步平坦無階梯的向山步道後輕鬆返家。',
          meals: '早餐：飯店百匯 ／ 午餐：埔里養生料理 ／ 晚餐：返程伴手點心盒',
          hotel: '溫暖的家',
          walk: '平面步道・約 3,500 步'
        }
      ]
    }
  };

  /* ------------------------------------------------------------------------
     系統狀態管理
     ------------------------------------------------------------------------ */
  const state = {
    activeTab: 'dashboard',
    activeRole: 'accounting',
    clientSafeShield: false,
    dashMode: 'net500',
    selectedMonthIdx: 9,

    // 可微調人事、店租與固定支出基準（對齊 #36 真實確認參數）
    opex: {
      empPayroll: 1230000,   // 資深OP($4.5萬×14+$10.8萬勞健保退=$73.8萬) + 會計新人($3萬×14+$7.2萬勞健保退=$49.2萬)
      brotherPay: 180000,    // 哥哥網站維護固定津貼 $15,000/月（另帶日本團賺 $250/人/天，月總收破 $5.5萬）
      storeRent: 360000,     // 羅東公正路1樓店租 $30,000/月
      dadPay: 0,             // 爸爸負責人固定薪資 $0
      storeAdmin: 913662,    // 水電電信保險公會 $24萬 + 網站系統 $6.6萬 + 公會轉介紹與績效獎金
      monthlyAdBudget: 30000 // 羅東與宜蘭在地廣告 $30,000/月
    },

    quote: {
      bizMode: 'self',
      cosellSupplier: '可樂旅遊',
      cosellRetailPrice: 39900,
      cosellCommission: 3200,
      paymentMethod: 'cash_wire',
      customTitle: '',
      customDaysList: null,
      destId: 'tohoku',
      days: 5,
      season: 'regular',
      pax: 16,
      hotelTier: 'deluxe',
      targetMarginPct: 13.5,
      localRebatePerPax: 1400,
      includeLuodongShuttle: true,
      includeTips: true,
      noShopping: true
    },
    lastComputedQuote: null,

    negotiation: {
      discountPerPax: 0,
      actualPax: 16,
      freeShuttleAbsorbed: false,
      freeTipsAbsorbed: false,
      giftInsure: false,
      giftVoucher: false
    },

    radarFilter: 'all',
    selectedRadarId: 'FY261015-THK',
    radarChannel: 'line',
    radarTours: [
      {
        id: 'FY261015-THK',
        date: '10/15 (四)',
        title: '日本東北奧入瀨溪・百選溫泉慢旅 5 日',
        engine: '日本秘境團｜哥哥帶團・含羅東專車接機',
        leader: '羅東公正路 林班長揪團',
        booked: 12,
        target: 16,
        max: 20,
        price: 44300,
        marginPct: 18.6,
        earlyBirdOffer: '補滿最後 4 席享早鳥折價 NT$ 800，另免收護照代辦費（省 $300）並升級 1,000 萬旅平險',
        audienceTag: '曾於門市辦護照或詢問日本賞楓之客戶（共 412 位）'
      },
      {
        id: 'FY261024-KYS',
        date: '10/24 (六)',
        title: '日本九州由布院・高千穗峽孝親小包團 5 日',
        engine: '6人成團商務專車｜孝親家庭線',
        leader: '羅東 陳小姐家庭揪伴',
        booked: 4,
        target: 6,
        max: 8,
        price: 45800,
        marginPct: 20.8,
        earlyBirdOffer: '再徵求 2 位即保證專車出團，含羅東到府專車接送桃園機場',
        audienceTag: '羅東高中家長與孝親小包團詢問名單（共 286 位）'
      },
      {
        id: 'FY261108-ZJJ',
        date: '11/08 (日)',
        title: '大陸張家界天門山・百龍電梯無購物 6 日',
        engine: '大陸熟齡慢遊｜全程電梯纜車免爬階梯',
        leader: '宜蘭退休教職員聯誼揪團',
        booked: 13,
        target: 16,
        max: 22,
        price: 36500,
        marginPct: 19.2,
        earlyBirdOffer: '差 3 位成團，報名免收台胞證代辦服務費並安排三排座寬敞巴士',
        audienceTag: '退休教職員與大陸山水線客戶（共 325 位）'
      },
      {
        id: 'FY261114-DAD',
        date: '11/14 (六)',
        title: '越南峴港會安古鎮・五星渡假小包團 5 日',
        engine: '東南亞純玩線｜含越南簽證代辦',
        leader: '五結 張先生家族合團',
        booked: 6,
        target: 10,
        max: 14,
        price: 33500,
        marginPct: 19.6,
        earlyBirdOffer: '差 4 位成團，早鳥報名含越南簽證規費並加贈 60 分鐘越式按摩',
        audienceTag: '門市機票詢價與東南亞渡假客群（共 304 位）'
      },
      {
        id: 'FY261122-HKR',
        date: '11/22 (日)',
        title: '宜蘭商業公會：日本北陸合掌村加賀屋考察 5 日',
        engine: '商業公會包團｜已達門檻保證出團',
        leader: '商業同業公會 林理事長專團',
        booked: 30,
        target: 28,
        max: 34,
        price: 46500,
        marginPct: 18.2,
        earlyBirdOffer: '已滿 30 位確定出團，尚餘 2 間雙人房開放會員眷屬加購報名',
        audienceTag: '商業公會理監事與企業主名單（內部專團連結）'
      },
      {
        id: 'FY261204-ALS',
        date: '12/04 (五)',
        title: '阿里山森林鐵道・日月潭包艇樂齡慢遊 3 日',
        engine: '每月固定出發團｜羅東門市直發',
        leader: '冬山社區長青會合團',
        booked: 20,
        target: 20,
        max: 24,
        price: 16500,
        marginPct: 17.5,
        earlyBirdOffer: '已滿 20 位確定出團，最後 4 席保留位，含羅東至南港高鐵來回接駁',
        audienceTag: '國旅鐵道與羅東冬山熟齡客戶（共 518 位）'
      }
    ],

    elderMode: false,
    crmCurrentSampleKey: 'sample1',
    parsedCustomer: null
  };

  const CRM_SAMPLES = {
    sample1: '阿美姐介紹 羅東鎮倉前路王金發大哥夫婦共2人(王大哥68歲、大嫂65歲) 手機0912-345-889 想問10月日本東北看楓葉泡溫泉5天 王大哥右腳膝蓋前年開過刀不能走太多階梯希望住近電梯洋室房 大嫂吃早齋而且兩個人都不吃牛肉 王大哥護照效期只到2027/02/10快不到6個月(通知來羅東高中對面門市換發代辦費$300) 希望羅東直接搭專車去桃園機場。',
    sample2: '舊名片整理：宜蘭縣五金商業同業公會 林建宏理事長(62歲) 電話0932-168-888 地址羅東鎮興東路 預計11月帶公會理監事與眷屬共32人去日本北陸合掌村住加賀屋考察5天 需提供A高規版與B超值版兩份報價單供理監事會審核 3位理監事對蝦蟹海鮮過敏 需開立代收轉付收據統編16889900 護照效期2029/10正常。',
    sample3: '舊名單文字：羅東高中退休教師聯誼會 陳淑華老師(67歲, 宜蘭市女中路, 0910-556-778) 邀退休老師共16人想去大陸張家界搭百龍電梯6天或日本九州慢旅 70歲以上有4位指定電梯房且全程不進購物站 其中2位吃全素(蛋奶不吃) 護照效期2031/05正常。'
  };

  /* ------------------------------------------------------------------------
     車型匹配與團體成本退佣試算核心
     ------------------------------------------------------------------------ */
  function getVehicleSpec(pax, dest) {
    if (pax <= 8) {
      return {
        key: 'van',
        label: '9人座商務專車（當地中文司導服務）',
        shortLabel: '9人座商務專車',
        needsTaiwanLeader: false,
        localDailyTotal: dest.localVehicleDaily.van,
        shuttleRoundtripTotal: dest.luodongShuttleTable.van
      };
    }
    if (pax <= 18) {
      return {
        key: 'midBus',
        label: '25人座中型巴士＋派任台灣領隊1名',
        shortLabel: '25人座中巴＋領隊',
        needsTaiwanLeader: true,
        localDailyTotal: dest.localVehicleDaily.midBus,
        shuttleRoundtripTotal: dest.luodongShuttleTable.midBus
      };
    }
    return {
      key: 'bigBus',
      label: '43人座大型遊覽車（保留寬敞空位）＋台灣領隊',
      shortLabel: '43人座大巴＋領隊',
      needsTaiwanLeader: true,
      localDailyTotal: dest.localVehicleDaily.bigBus,
      shuttleRoundtripTotal: dest.luodongShuttleTable.bigBus
    };
  }

  const WHOLESALER_SAMPLES = {
    ws1:
      '【可樂旅遊同業傳單 團號COL-SDJ05A】楓紅東北奧入瀨溪、松島遊船、百選花卷溫泉五日(含稅)\n' +
      'Day 1 桃園國際機場集合／仙台空港 → 日本三景松島遊船 → 仙台或松島溫泉｜早餐：溫暖的家 午餐：機上套餐 晚餐：溫泉會席料理｜住宿：松島大觀莊或同級\n' +
      'Day 2 世界遺產平泉中尊寺 → 嚴美溪郭公糰子 → 十和田湖畔散步｜早餐：飯店內 午餐：日式風味御膳 晚餐：飯店百匯自助餐｜住宿：花卷溫泉千秋閣\n' +
      'Day 3 奧入瀨溪流賞楓步道 → 津輕藩睡魔村 → 青森溫泉鄉｜早餐：飯店內 午餐：十和田湖釜飯 晚餐：青森帆立貝鄉土宴｜住宿：青森屋或南部屋海扇閣\n' +
      'Day 4 青森觀光蘋果園採果 → 角館武家屋敷古街 → 仙台一番街商圈｜早餐：飯店內 午餐：秋田比內地雞御膳 晚餐：和牛燒肉或涮涮鍋｜住宿：仙台大都會飯店\n' +
      'Day 5 仙台朝市 → 仙台空港／桃園國際機場解散｜早餐：飯店內 午餐：機上套餐 晚餐：敬請自理｜住宿：溫暖的家',
    ws2:
      '【雄獅同業B2B專區 團號26JK920】九州由布院之森鐵道、太宰府、別府海地獄溫泉五日\n' +
      '第1天 桃園機場集合／福岡空港 → 太宰府天滿宮 → 日田溫泉｜早餐：機上簡餐 午餐：博多水炊鍋 晚餐：溫泉會席｜住宿：日田龜山亭溫泉旅館\n' +
      '第2天 由布院之森觀光列車 → 金鱗湖晨霧街道 → 別府溫泉鄉｜早餐：飯店內 午餐：豐後牛釜飯 晚餐：百匯自助餐｜住宿：別府杉乃井溫泉渡假村\n' +
      '第3天 別府海地獄足湯庭園 → 阿蘇草千里景觀 → 熊本城城彩苑｜早餐：飯店內 午餐：阿蘇赤牛御膳 晚餐：飯店會席或百匯｜住宿：熊本日航大飯店\n' +
      '第4天 柳川搖櫓遊船 → 福岡天神或啦啦寶都購物中心｜早餐：飯店內 午餐：柳川蒸籠鰻魚飯 晚餐：博多海鮮鍋物｜住宿：福岡大倉飯店\n' +
      '第5天 福岡空港／桃園國際機場各自賦歸｜早餐：飯店內 午餐：機上套餐 晚餐：溫暖的家｜住宿：溫暖的家',
    ws3:
      '【東南旅遊同業網 團號26JPK55】北陸白川鄉合掌村、兼六園、新穗高纜車溫泉五日(含稅)\n' +
      'Day 1 桃園國際機場集合／小松空港 → 金澤兼六園 → 加賀溫泉鄉｜早餐：機上套餐 午餐：加賀旬味御膳 晚餐：溫泉會席料理｜住宿：山代溫泉琉璃光或同級\n' +
      'Day 2 白川鄉合掌村童話聚落 → 飛驒高山古街 → 奧飛驒溫泉｜早餐：飯店內 午餐：飛驒牛朴葉味噌燒 晚餐：溫泉懷石宴｜住宿：高山綠色飯店\n' +
      'Day 3 新穗高雙層高空纜車 → 上高地大正池平緩湖畔 → 長野溫泉｜早餐：飯店內 午餐：信州蕎麥山菜御膳 晚餐：飯店百匯自助餐｜住宿：松代皇家溫泉飯店\n' +
      'Day 4 東茶屋街文化散步 → 金澤金箔工藝館 → 三井暢貨園區｜早餐：飯店內 午餐：近江町海鮮壽司 晚餐：日式涮涮鍋御膳｜住宿：金澤日航飯店\n' +
      'Day 5 小松空港／桃園國際機場解散｜早餐：飯店內 午餐：機上套餐 晚餐：溫暖的家｜住宿：溫暖的家'
  };

  function parseWholesalerText(rawText, includeLuodongShuttle) {
    const cleaned = String(rawText || '')
      .replace(/【.*?(?:可樂|雄獅|東南|長汎|五福|喜鴻|山富|百威).*?】/g, '')
      .replace(/(?:可樂旅遊|雄獅旅遊|東南旅遊|長汎假期|五福旅遊|喜鴻假期)/g, '富元旅遊')
      .replace(/團號[:：]?[A-Za-z0-9\-_]+/g, '')
      .trim();

    const lines = cleaned.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) return null;

    let customTitle = '日本精選溫泉慢旅';
    const dayLines = [];

    lines.forEach((line, idx) => {
      if (/^(?:Day\s*\d+|第\s*\d+\s*[天日])/i.test(line)) {
        dayLines.push(line);
      } else if (idx === 0) {
        customTitle = line.replace(/\(含稅\)|（含稅）/g, '').trim();
      }
    });

    if (dayLines.length === 0) return null;

    const parsedDays = dayLines.map((line, i) => {
      const body = line.replace(/^(?:Day\s*\d+|第\s*\d+\s*[天日])\s*/i, '');
      const parts = body.split(/[｜|]/).map((s) => s.trim());
      let routeTitle = parts[0] || `第 ${i + 1} 天精選行程`;
      let meals = parts[1] || '早餐：飯店內用 ／ 午餐：當地風味御膳 ／ 晚餐：溫泉會席料理';
      let hotel = (parts[2] || '精選溫泉或市區飯店').replace(/^住宿[:：]\s*/, '');

      if (includeLuodongShuttle && i === 0) {
        routeTitle = routeTitle.replace(/桃園國際機場集合|桃園機場集合/, '羅東公正路門市專車出發 → 桃園機場');
      }
      if (includeLuodongShuttle && i === dayLines.length - 1) {
        routeTitle = routeTitle.replace(/桃園國際機場解散|桃園國際機場各自賦歸/, '桃園機場 → 專車接返宜蘭羅東門市');
      }

      return {
        title: routeTitle,
        desc: i === 0 && includeLuodongShuttle
          ? '富元專屬安排：於羅東高中正對面公正路 353 號門市集合搭乘專車前往桃園機場，省去自行搬運行李轉車不便。'
          : '依團體舒適節奏安排參觀與休息時間，領隊全程隨行協助長輩與貴賓。',
        meals,
        hotel,
        walk: '舒適慢行・領隊隨行照料'
      };
    });

    return {
      title: customTitle,
      days: parsedDays.length,
      daysList: parsedDays
    };
  }

  function calculateTourEconomics(params) {
    const dest = DESTINATIONS[params.destId] || DESTINATIONS.tohoku;
    const days = params.customDaysList ? params.customDaysList.length : (Number(params.days) || dest.defaultDays);
    const nights = Math.max(1, days - 1);
    const pax = Math.max(4, Number(params.pax) || 16);
    const vehicle = getVehicleSpec(pax, dest);

    // 依收款方式計算刷卡手續費成本（刷富元自家卡機約 2%；現金匯款或轉刷大盤代刷單為 0%）
    const payMethod = params.paymentMethod || 'cash_wire';

    // 模式二：同業併團退佣模式（參團，跟可樂／雄獅／東南併團賺退佣）
    if (params.bizMode === 'cosell') {
      const baseRetail = Math.max(5000, Number(params.cosellRetailPrice) || 39900);
      const commPerPax = Math.max(0, Number(params.cosellCommission) || 3200);
      const shuttleAddPerPax = params.includeLuodongShuttle
        ? Math.round(vehicle.shuttleRoundtripTotal / pax)
        : 0;
      const suggestedPrice = baseRetail + (params.includeLuodongShuttle ? Math.ceil(shuttleAddPerPax / 100) * 100 : 0);
      const upstreamNetPerPax = baseRetail - commPerPax;
      const cardFeePerPax = payMethod === 'fuyuan_card' ? Math.round(suggestedPrice * 0.02) : 0;
      const totalCostPerPax = upstreamNetPerPax + shuttleAddPerPax + cardFeePerPax;
      const trueUnitGP = suggestedPrice - totalCostPerPax;
      const totalRevenue = suggestedPrice * pax;
      const totalGP = trueUnitGP * pax;
      const trueMarginPct = totalRevenue > 0 ? (totalGP / totalRevenue) * 100 : 0;

      return {
        bizMode: 'cosell',
        cosellSupplier: params.cosellSupplier || '可樂旅遊',
        paymentMethod: payMethod,
        cardFeePerPax,
        brotherTripIncome: 0,
        dest,
        displayTitle: params.customTitle || dest.title,
        days,
        nights,
        pax,
        season: params.season,
        hotelTier: params.hotelTier,
        vehicle,
        breakdown: {
          transportPerPax: upstreamNetPerPax,
          hotelPerPax: 0,
          mealTicketPerPax: 0,
          localBusPerPax: 0,
          totalLocalBusCost: 0,
          leaderAmortizedPerPax: 0,
          tipsPerPax: 0,
          leaderAndTipsPerPax: 0,
          totalLeaderDispatch: 0,
          shuttlePerPax: shuttleAddPerPax,
          shuttleRoundtripTotal: vehicle.shuttleRoundtripTotal,
          insurancePerPax: cardFeePerPax,
          airlineRebatePerPax: 0,
          localRebatePerPax: 0,
          backendRebatePerPax: 0,
          upstreamRetail: baseRetail,
          cosellCommPerPax: commPerPax
        },
        totalCostPerPax,
        suggestedPrice,
        surfaceUnitGP: trueUnitGP,
        trueUnitGP,
        totalRevenue,
        surfaceTotalGP: totalGP,
        totalGP,
        surfaceMarginPct: trueMarginPct,
        actualMarginPct: trueMarginPct,
        planAPrice: suggestedPrice + 3000,
        planBPrice: suggestedPrice
      };
    }

    const seasonMult = params.season === 'low' ? 0.92 : params.season === 'peak' ? 1.15 : 1.0;

    const transportPerPax = Math.round(dest.transportCost * seasonMult);
    const nightlyRate = dest.hotelDaily[params.hotelTier] || dest.hotelDaily.deluxe;
    const hotelPerPax = Math.round(nightlyRate * nights * seasonMult);

    const purePlayAdd = params.noShopping ? dest.noShopDailySurcharge * days : 0;
    const mealTicketPerPax = Math.round(dest.mealTicketDaily * days + purePlayAdd);

    const totalLocalBusCost = vehicle.localDailyTotal * days;
    const localBusPerPax = Math.round(totalLocalBusCost / pax);

    const totalLeaderDispatch = vehicle.needsTaiwanLeader
      ? dest.leaderFixedCost + dest.leaderDailyWage * days
      : Math.round(dest.leaderDailyWage * 0.6 * days);
    const leaderAmortizedPerPax = Math.round(totalLeaderDispatch / pax);
    const tipsPerPax = params.includeTips ? dest.dailyTip * days : 0;
    const leaderAndTipsPerPax = leaderAmortizedPerPax + tipsPerPax;

    const shuttlePerPax = params.includeLuodongShuttle
      ? Math.round(vehicle.shuttleRoundtripTotal / pax)
      : 0;

    const insurancePerPax = dest.insuranceAdmin;

    const totalCostPerPax =
      transportPerPax +
      hotelPerPax +
      mealTicketPerPax +
      localBusPerPax +
      leaderAndTipsPerPax +
      shuttlePerPax +
      insurancePerPax;

    const surfaceMarginRatio = Math.min(0.4, Math.max(0.06, Number(params.targetMarginPct) / 100));
    const rawPrice = totalCostPerPax / (1 - surfaceMarginRatio);
    const suggestedPrice = Math.ceil(rawPrice / 100) * 100;
    const cardFeePerPax = payMethod === 'fuyuan_card' ? Math.round(suggestedPrice * 0.02) : 0;
    const adjustedCostPerPax = totalCostPerPax + cardFeePerPax;

    // 哥哥隨團計酬：日本線領隊兼導遊 $250/人/天；東南亞與大陸純領隊 $100/人/天
    const brotherDailyRatePerPax = dest.regionType === 'japan' ? 250 : (dest.regionType === 'domestic' ? 150 : 100);
    const brotherTripIncome = brotherDailyRatePerPax * pax * days;

    const surfaceUnitGP = suggestedPrice - adjustedCostPerPax;
    const airlineRebatePerPax = dest.airlineRebatePerPax;
    const localRebatePerPax = Number(params.localRebatePerPax ?? dest.defaultLocalRebatePerPax);
    const backendRebatePerPax = airlineRebatePerPax + localRebatePerPax;

    const trueUnitGP = surfaceUnitGP + backendRebatePerPax;
    const totalRevenue = suggestedPrice * pax;
    const surfaceTotalGP = surfaceUnitGP * pax;
    const trueTotalGP = trueUnitGP * pax;
    const surfaceMarginPct = totalRevenue > 0 ? (surfaceTotalGP / totalRevenue) * 100 : 0;
    const trueMarginPct = totalRevenue > 0 ? (trueTotalGP / totalRevenue) * 100 : 0;

    const planAPrice = params.hotelTier === 'luxury'
      ? suggestedPrice
      : Math.ceil((suggestedPrice + (dest.hotelDaily.luxury - nightlyRate) * nights * 1.15) / 100) * 100;
    const planBPrice = params.hotelTier === 'standard'
      ? suggestedPrice
      : Math.ceil((suggestedPrice - (nightlyRate - dest.hotelDaily.standard) * nights * 1.12) / 100) * 100;

    return {
      bizMode: 'self',
      paymentMethod: payMethod,
      cardFeePerPax,
      brotherDailyRatePerPax,
      brotherTripIncome,
      dest,
      displayTitle: params.customTitle || dest.title,
      days,
      nights,
      pax,
      season: params.season,
      hotelTier: params.hotelTier,
      vehicle,
      breakdown: {
        transportPerPax,
        hotelPerPax,
        mealTicketPerPax,
        localBusPerPax,
        totalLocalBusCost,
        leaderAmortizedPerPax,
        tipsPerPax,
        leaderAndTipsPerPax,
        totalLeaderDispatch,
        shuttlePerPax,
        shuttleRoundtripTotal: vehicle.shuttleRoundtripTotal,
        insurancePerPax: insurancePerPax + cardFeePerPax,
        airlineRebatePerPax,
        localRebatePerPax,
        backendRebatePerPax
      },
      totalCostPerPax: adjustedCostPerPax,
      suggestedPrice,
      surfaceUnitGP,
      trueUnitGP,
      totalRevenue,
      surfaceTotalGP,
      totalGP: trueTotalGP,
      surfaceMarginPct,
      actualMarginPct: trueMarginPct,
      planAPrice,
      planBPrice
    };
  }

  /* ------------------------------------------------------------------------
     成員視角與防窺遮罩切換
     ------------------------------------------------------------------------ */
  function renderRoleBanner() {
    const roleCfg = TEAM_ROLES[state.activeRole] || TEAM_ROLES.accounting;
    const banner = document.getElementById('role-context-banner');
    banner.innerHTML = `
      <div>
        <strong style="color:var(--ink-900);margin-right:8px;">目前視角：${escapeHtml(roleCfg.badge)}</strong>
        <span>${escapeHtml(roleCfg.desc)}</span>
      </div>
      <button type="button" class="btn btn-outline btn-sm" id="btn-role-quick-jump">${escapeHtml(roleCfg.actionLabel)}</button>
    `;
    document.getElementById('btn-role-quick-jump').addEventListener('click', () => {
      switchTab(roleCfg.targetTab);
    });

    document.body.classList.toggle('client-safe-mode', state.clientSafeShield);
    const shieldBtn = document.getElementById('btn-privacy-shield');
    shieldBtn.setAttribute('aria-pressed', state.clientSafeShield ? 'true' : 'false');
    shieldBtn.textContent = state.clientSafeShield
      ? '客戶防窺遮罩：已開啟（隱藏內部成本與退佣）'
      : '客戶防窺遮罩：關閉';
  }

  function switchTab(tabId) {
    state.activeTab = tabId;
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      const active = btn.dataset.tab === tabId;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    document.querySelectorAll('.module-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === 'panel-' + tabId);
    });

    if (tabId === 'negotiate') {
      renderNegotiationModule();
    } else if (tabId === 'crm-elder') {
      renderMobileQuotePreview();
    }
  }

  /* ------------------------------------------------------------------------
     模組 1：老闆營運總覽與真實薪資損益
     ------------------------------------------------------------------------ */
  function renderDashboard() {
    const isTarget = state.dashMode === 'net500';
    const scale = isTarget ? 1.0 : 0.6835;
    const annualGrossProfit = isTarget ? 8553240 : 5846360;

    const annualAdSpend = state.opex.monthlyAdBudget * 12;
    const storeAdminAdjusted = isTarget
      ? state.opex.storeAdmin
      : Math.max(0, state.opex.storeAdmin - 285344);
    const totalOpex =
      state.opex.empPayroll +
      state.opex.brotherPay +
      state.opex.storeRent +
      state.opex.dadPay +
      storeAdminAdjusted +
      annualAdSpend;

    const preTaxNetProfit = annualGrossProfit - totalOpex;
    const targetEbt = 5000000;
    const achievePct = Math.max(0, (preTaxNetProfit / targetEbt) * 100);

    document.getElementById('kpi-annual-val').textContent = fmtNTD(preTaxNetProfit);
    document.getElementById('kpi-annual-bar').style.width = Math.min(100, achievePct).toFixed(1) + '%';
    document.getElementById('kpi-annual-target-text').textContent =
      `總毛利 ${(annualGrossProfit / 10000).toFixed(1)} 萬 － 人事管銷 ${(totalOpex / 10000).toFixed(1)} 萬`;
    document.getElementById('kpi-annual-gap-text').textContent =
      state.dashMode === 'net500'
        ? `500萬目標達成率 ${achievePct.toFixed(1)}%`
        : `首年穩健期淨利 ${(preTaxNetProfit / 10000).toFixed(1)} 萬`;

    const octProfit = Math.round(748000 * scale);
    document.getElementById('kpi-month-profit').textContent = fmtNTD(octProfit);
    document.getElementById('kpi-month-rev').textContent =
      `團費表面毛利 ${(49.5 * scale).toFixed(1)} 萬 ＋ 退佣與證照 ${(25.3 * scale).toFixed(1)} 萬`;

    document.getElementById('ad-budget-label').textContent =
      `${fmtNTD(state.opex.monthlyAdBudget)} / 月（年計 ${fmtNTD(annualAdSpend)}）`;
    document.getElementById('opex-total-display').textContent = fmtNTD(totalOpex);
    const ebtEl = document.getElementById('opex-ebt-display');
    ebtEl.textContent = fmtNTD(preTaxNetProfit);
    ebtEl.style.color = preTaxNetProfit >= 5000000 ? 'var(--ok-text)' : 'var(--brand-ochre)';

    // 1–12月毛利長條圖
    const barsWrap = document.getElementById('monthly-bars-container');
    const maxTotal = Math.max(...MONTHLY_PROFIT_DATA.map((d) => (d.tour + d.rebate + d.counter) * scale));

    barsWrap.innerHTML = MONTHLY_PROFIT_DATA.map((d, idx) => {
      const vTour = +(d.tour * scale).toFixed(1);
      const vRebate = +(d.rebate * scale).toFixed(1);
      const vCounter = +(d.counter * scale).toFixed(1);
      const sum = +(vTour + vRebate + vCounter).toFixed(1);
      const totalHeightPx = Math.max(24, Math.round((sum / maxTotal) * 148));
      const hCounter = Math.max(4, Math.round((vCounter / sum) * totalHeightPx));
      const hRebate = Math.max(4, Math.round((vRebate / sum) * totalHeightPx));
      const hTour = Math.max(6, totalHeightPx - hCounter - hRebate);
      const isSelected = idx === state.selectedMonthIdx;

      return `
        <div class="m-bar-col num ${isSelected ? 'selected' : ''}" data-month-idx="${idx}" title="${d.m} 綜合毛利 ${sum} 萬">
          <div class="m-bar-val">${sum}萬</div>
          <div class="m-bar-stack" style="height:${totalHeightPx}px;">
            <div class="m-seg-counter" style="height:${hCounter}px;"></div>
            <div class="m-seg-rebate" style="height:${hRebate}px;"></div>
            <div class="m-seg-tour" style="height:${hTour}px;"></div>
          </div>
          <div class="m-bar-label">${d.m}</div>
        </div>
      `;
    }).join('');

    barsWrap.querySelectorAll('.m-bar-col').forEach((col) => {
      col.addEventListener('click', () => {
        state.selectedMonthIdx = Number(col.dataset.monthIdx);
        renderDashboard();
      });
    });

    const sel = MONTHLY_PROFIT_DATA[state.selectedMonthIdx];
    const selTour = Math.round(sel.tour * scale * 10000);
    const selRebate = Math.round(sel.rebate * scale * 10000);
    const selCounter = Math.round(sel.counter * scale * 10000);
    document.getElementById('monthly-detail-strip').innerHTML = `
      <div>
        <strong>${sel.m}毛利明細（合計 ${fmtNTD(selTour + selRebate + selCounter)}）：</strong>
        <span>團體表面毛利 ${fmtNTD(selTour)}</span> ／
        <span>機票與日本退佣 ${fmtNTD(selRebate)}</span> ／
        <span>門市證照機票 ${fmtNTD(selCounter)}</span>
      </div>
      <div style="color:var(--ink-500);">${escapeHtml(sel.note)}</div>
    `;

    // 三大業務來源
    document.getElementById('product-contribution-list').innerHTML = BUSINESS_STREAMS.map((p) => {
      const scaledVal = Math.round(p.annualProfit * scale);
      return `
        <div class="stream-row">
          <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;font-weight:600;font-size:0.89rem;">
            <span>${escapeHtml(p.name)}</span>
            <span class="num">${fmtNTD(scaledVal)} (${p.share}%)</span>
          </div>
          <div class="progress-track" style="margin:6px 0;">
            <div class="progress-fill" style="width:${p.share}%;"></div>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:0.79rem;color:var(--ink-500);">
            <span>${escapeHtml(p.routes)}</span>
            <span>${escapeHtml(p.note)}</span>
          </div>
        </div>
      `;
    }).join('');

    renderConversionEstimate();
  }

  function renderConversionEstimate() {
    const budget = state.opex.monthlyAdBudget;
    const passportWalkins = Math.round(145 + budget / 700);
    const newLineContacts = Math.round(budget / 85 + passportWalkins * 0.78);
    const tourInquiries = Math.round(newLineContacts * 0.31);
    const closedPax = Math.max(6, Math.round(tourInquiries * 0.33));

    const counterProfit = passportWalkins * 340;
    const fitTicketProfit = Math.round(newLineContacts * 0.13 * 1180);
    const groupProfit = closedPax * 8200;
    const totalMonthlyContribution = counterProfit + fitTicketProfit + groupProfit;

    document.getElementById('funnel-bars-wrapper').innerHTML = `
      <div style="background:var(--bg-muted);border:1px solid var(--border-line);border-radius:var(--radius-md);padding:16px;" class="num">
        <div style="font-weight:700;color:var(--ink-900);margin-bottom:10px;font-size:0.93rem;">每月門市收件與社群轉換預估（月廣告預算 ${fmtNTD(budget)}）</div>
        <div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--border-line);font-size:0.85rem;">
          <span>一樓門市護照與簽證收件數</span>
          <strong>約 ${passportWalkins} 件／月（毛利 ${fmtNTD(counterProfit)}）</strong>
        </div>
        <div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--border-line);font-size:0.85rem;">
          <span>新增 LINE 官方帳號聯絡人（門市掃碼＋社群）</span>
          <strong>約 ${newLineContacts} 人／月</strong>
        </div>
        <div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--border-line);font-size:0.85rem;">
          <span>自由行機票與日本包車代訂退佣</span>
          <strong>${fmtNTD(fitTicketProfit)}／月</strong>
        </div>
        <div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid var(--border-line);font-size:0.85rem;">
          <span>團體旅遊報名成交人數（約 ${tourInquiries} 組詢價）</span>
          <strong>約 ${closedPax} 人／月（含退佣毛利 ${fmtNTD(groupProfit)}）</strong>
        </div>
        <div style="display:flex;justify-content:space-between;padding:8px 0 0 0;font-size:0.88rem;">
          <span>當月預估綜合毛利貢獻合計</span>
          <strong style="color:var(--ok-text);">${fmtNTD(totalMonthlyContribution)}／月</strong>
        </div>
      </div>
    `;
  }

  /* ------------------------------------------------------------------------
     模組 2：團體報價與雙方案試算
     ------------------------------------------------------------------------ */
  function renderQuoteModule() {
    const q = state.quote;
    const calc = calculateTourEconomics(q);
    state.lastComputedQuote = calc;
    const b = calc.breakdown;

    document.getElementById('q-pax-display').textContent = `${calc.pax} 人（${calc.vehicle.shortLabel}）`;
    document.getElementById('q-margin-target-label').textContent = Number(q.targetMarginPct).toFixed(1) + '%';
    document.getElementById('q-rebate-label').textContent = '+ ' + fmtNTD(b.backendRebatePerPax) + ' / 人';
    document.getElementById('q-rebate-detail-note').textContent =
      `含甲種機票後退佣 ${fmtNTD(b.airlineRebatePerPax)}/人 ＋ 當地飯店餐廳同業退佣 ${fmtNTD(b.localRebatePerPax)}/人`;

    document.querySelectorAll('#q-pax-presets .preset-btn').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.pax) === calc.pax);
    });

    const shuttleNote = calc.dest.regionType === 'domestic'
      ? `羅東門市至南港高鐵站來回專車（整車 ${fmtNTD(b.shuttleRoundtripTotal)} ÷ ${calc.pax} 人＝每人 ${fmtNTD(b.shuttlePerPax)}）`
      : `羅東公正路門市集合直達桃園機場（整車來回 ${fmtNTD(b.shuttleRoundtripTotal)} ÷ ${calc.pax} 人＝每人攤提 ${fmtNTD(b.shuttlePerPax)}）`;
    document.getElementById('q-shuttle-desc').textContent = shuttleNote;

    document.getElementById('q-out-price').textContent = fmtNTD(calc.suggestedPrice);
    document.getElementById('q-out-cost-sub').textContent = '每人表面成本 ' + fmtNTD(calc.totalCostPerPax);
    document.getElementById('q-out-unit-gp').textContent = fmtNTD(calc.trueUnitGP);
    document.getElementById('q-out-rebate-sub').textContent =
      `表面 ${fmtNTD(calc.surfaceUnitGP)} + 退佣 ${fmtNTD(b.backendRebatePerPax)}`;
    document.getElementById('q-out-total-gp').textContent = fmtNTD(calc.totalGP);
    document.getElementById('q-out-total-rev').textContent = `整團總團費 ${fmtNTD(calc.totalRevenue)}（${calc.pax}人）`;
    document.getElementById('q-out-margin-pct').textContent = calc.actualMarginPct.toFixed(1) + '%';

    document.getElementById('q-out-margin-tag').textContent = calc.actualMarginPct >= 16
      ? `表面毛利 ${calc.surfaceMarginPct.toFixed(1)}%，加計退佣實賺 ${calc.actualMarginPct.toFixed(1)}%`
      : `綜合毛利 ${calc.actualMarginPct.toFixed(1)}%，請留意議價空間`;

    const isCosell = calc.bizMode === 'cosell';
    document.getElementById('q-cosell-controls').style.display = isCosell ? 'block' : 'none';
    document.getElementById('q-ab-card-wrapper').style.display = isCosell ? 'none' : 'block';

    if (isCosell) {
      const commPct = b.upstreamRetail > 0 ? ((b.cosellCommPerPax / b.upstreamRetail) * 100).toFixed(1) : '0.0';
      document.getElementById('q-cosell-comm-label').textContent = `${fmtNTD(b.cosellCommPerPax)}（退佣率 ${commPct}%）`;
    }

    // 線上刷卡、四種收款分流與哥哥帶團計酬提示
    const payGuardEl = document.getElementById('q-payment-guard-box');
    const cardFeeEst = Math.round(calc.suggestedPrice * 0.02);
    if (isCosell) {
      payGuardEl.className = 'payment-guard-box upstream-card internal-secret';
      payGuardEl.innerHTML =
        `<strong>配合大盤（${escapeHtml(calc.cosellSupplier)}）收款與刷卡防呆提醒：</strong>` +
        (calc.paymentMethod === 'fuyuan_card'
          ? `目前選用「刷富元自家卡機」，每刷 1 人扣除 2% 手續費 ${fmtNTD(calc.cardFeePerPax)}，退佣由 ${fmtNTD(b.cosellCommPerPax)} 縮水為 ${fmtNTD(calc.trueUnitGP)}。建議改選「轉刷 ${escapeHtml(calc.cosellSupplier)} 上游代刷卡單」或匯款現金，即可完整保住退佣。`
          : `同業併團退佣為 ${fmtNTD(b.cosellCommPerPax)}/人。若客戶欲刷卡，請務必使用「${escapeHtml(calc.cosellSupplier)} 上游代刷卡授權單」免扣富元 2% 手續費（省 ${fmtNTD(cardFeeEst)}/人），富元僅就差額開立代收轉付收據。`);
    } else {
      const roleNote = calc.dest.regionType === 'japan'
        ? `哥哥帶本團（日本領隊兼導遊 $250/人/天 × ${calc.pax}人 × ${calc.days}日）個人可實領服務費 <strong>${fmtNTD(calc.brotherTripIncome)}</strong>。`
        : `若派哥哥擔任純領隊（$100/人/天 × ${calc.pax}人 × ${calc.days}日）個人可領領隊費 <strong>${fmtNTD(calc.brotherTripIncome)}</strong>。`;
      payGuardEl.className = 'payment-guard-box direct-paylink internal-secret';
      payGuardEl.innerHTML =
        `<strong>收款試算與哥哥帶團計酬：</strong>` +
        (calc.paymentMethod === 'fuyuan_card'
          ? `已計入刷富元自家卡機 2% 手續費成本（${fmtNTD(calc.cardFeePerPax)}/人），扣除後真實綜合毛利仍達 ${calc.actualMarginPct.toFixed(1)}%。`
          : `目前為現金／匯款收款（0% 手續費）；若客戶刷富元線上刷卡或店內卡機，每人約需負擔 2% 手續費 ${fmtNTD(cardFeeEst)}。`) +
        ` ｜ ${roleNote}`;
    }

    // A/B 雙方案卡片
    document.getElementById('q-ab-compare-cards').innerHTML = `
      <div class="ab-box primary">
        <div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px;">
          <strong style="color:var(--ink-900);font-size:0.92rem;">A 方案：高規百選名湯版（公會與孝親推薦）</strong>
          <strong class="num" style="font-size:1.15rem;color:var(--brand-ochre);white-space:nowrap;">${fmtNTD(calc.planAPrice)} <small style="font-size:0.75rem;color:var(--ink-500);">/人</small></strong>
        </div>
        <div style="font-size:0.83rem;color:var(--ink-700);margin-top:6px;">
          升等百選溫泉名旅館一泊二食、獨立晚宴包廂、含羅東專車機場來回接送、領隊小費全含與 1,000 萬旅平險。
        </div>
      </div>
      <div class="ab-box">
        <div style="display:flex;justify-content:space-between;align-items:baseline;gap:10px;">
          <strong style="color:var(--ink-900);font-size:0.92rem;">B 方案：超值精選標準版（預算比價友善）</strong>
          <strong class="num" style="font-size:1.15rem;color:var(--brand-navy);white-space:nowrap;">${fmtNTD(calc.planBPrice)} <small style="font-size:0.75rem;color:var(--ink-500);">/人</small></strong>
        </div>
        <div style="font-size:0.83rem;color:var(--ink-700);margin-top:6px;">
          安排 4 星舒適溫泉與市區電梯飯店，主要景點與羅東機場接駁不縮水，適合公會預算審核比價。
        </div>
      </div>
    `;

    const total = calc.totalCostPerPax;
    const rows = isCosell
      ? [
          {
            name: '上游大盤同業結帳價（Net 價）',
            desc: `大盤直客牌價 ${fmtNTD(b.upstreamRetail)} － 同業退佣 ${fmtNTD(b.cosellCommPerPax)}/人`,
            cost: b.transportPerPax
          },
          {
            name: '宜蘭羅東—桃機專車接駁加購',
            desc: q.includeLuodongShuttle
              ? `富元另派羅東來回專車（整車 ${fmtNTD(b.shuttleRoundtripTotal)} ÷ ${calc.pax} 人攤提）`
              : '未加購（依大盤規定於桃園機場集合）',
            cost: b.shuttlePerPax
          }
        ]
      : [
          { name: '機票／高鐵主交通費', desc: calc.dest.transportName, cost: b.transportPerPax },
          { name: '住宿飯店費用分攤', desc: `${calc.nights} 晚住宿（${q.hotelTier === 'luxury' ? '高規名旅館' : q.hotelTier === 'deluxe' ? '百選溫泉標準' : '4星舒適飯店'}）`, cost: b.hotelPerPax },
          { name: '當地餐食與門票船資', desc: `${calc.days} 日特色餐食門票${q.noShopping ? '（含不進購物站成本）' : ''}`, cost: b.mealTicketPerPax },
          { name: '當地包車費用攤提', desc: `${calc.vehicle.label}（整車 ${fmtNTD(b.totalLocalBusCost)} ÷ ${calc.pax} 人）`, cost: b.localBusPerPax },
          { name: '領隊出差分攤與服務費', desc: `領隊出差攤提 ${fmtNTD(b.leaderAmortizedPerPax)} ＋ ${q.includeTips ? '全程服務費 ' + fmtNTD(b.tipsPerPax) : '服務費外加 NT$ 0'}`, cost: b.leaderAndTipsPerPax },
          { name: '宜蘭羅東—桃機專車接駁', desc: q.includeLuodongShuttle ? `來回專車（整車 ${fmtNTD(b.shuttleRoundtripTotal)} ÷ ${calc.pax} 人攤提）` : '未包含（自行前往集合）', cost: b.shuttlePerPax },
          { name: '旅行業責任保險與行政規費', desc: '甲種旅責險（500萬意外＋20萬意外醫療）與品保行政作業', cost: b.insurancePerPax }
        ];

    document.getElementById('q-cost-tbody').innerHTML = rows.map((r) => {
      const pct = total > 0 ? ((r.cost / total) * 100).toFixed(1) : '0.0';
      return `
        <tr>
          <td><strong>${r.name}</strong></td>
          <td style="color:var(--ink-500);font-size:0.82rem;">${escapeHtml(r.desc)}</td>
          <td class="right"><strong>${fmtNTD(r.cost)}</strong></td>
          <td class="right" style="color:var(--ink-500);">${pct}%</td>
        </tr>
      `;
    }).join('') + `
      <tr style="background:var(--bg-muted);font-weight:600;">
        <td colspan="2">每人表面直接成本合計 ｜ 建議對客報價 ${fmtNTD(calc.suggestedPrice)}（表面毛利 ${fmtNTD(calc.surfaceUnitGP)}）</td>
        <td class="right">${fmtNTD(total)}</td>
        <td class="right">100%</td>
      </tr>
      <tr style="background:var(--ok-bg);color:var(--ok-text);font-weight:600;">
        <td colspan="2">加計後端同業退佣：機票退佣 ${fmtNTD(b.airlineRebatePerPax)} ＋ 當地飯店餐廳回扣 ${fmtNTD(b.localRebatePerPax)}</td>
        <td class="right">+ ${fmtNTD(b.backendRebatePerPax)}</td>
        <td class="right">同業退佣</td>
      </tr>
      <tr style="font-weight:700;">
        <td colspan="2">單客真實毛利 ＝ ${fmtNTD(calc.trueUnitGP)} ｜ 整團 ${calc.pax} 人預估真實總毛利 ＝ ${fmtNTD(calc.totalGP)}</td>
        <td class="right">${fmtNTD(calc.trueUnitGP)}</td>
        <td class="right">${calc.actualMarginPct.toFixed(1)}%</td>
      </tr>
    `;

    const dailyList = buildDynamicItinerary(calc, q);
    document.getElementById('q-itin-heading').textContent = `${calc.displayTitle} ${calc.days} 日 行程規劃表`;
    document.getElementById('q-itin-subheading').textContent =
      `${q.includeLuodongShuttle ? '含羅東公正路門市來回專車接駁' : '機場或高鐵站集合'} ｜ ${q.noShopping ? '全程不進強迫購物站' : '標準行程'} ｜ 長輩平緩動線`;

    document.getElementById('q-itinerary-list').innerHTML = dailyList.map((d, i) => `
      <div class="day-row">
        <div class="day-num-col">
          <div class="day-num-label num">DAY ${i + 1}</div>
          <div class="day-walk-note">${escapeHtml(d.walk)}</div>
        </div>
        <div class="day-body">
          <h4>第 ${i + 1} 天｜${escapeHtml(d.title)}</h4>
          <p>${escapeHtml(d.desc)}</p>
          <div class="day-meta">
            <div>${escapeHtml(d.meals)}</div>
            <div style="margin-top:2px;">住宿：${escapeHtml(d.hotel)}</div>
          </div>
        </div>
      </div>
    `).join('');

    const negSelect = document.getElementById('neg-tour-switcher');
    if (negSelect && negSelect.value !== q.destId) {
      negSelect.value = q.destId;
    }
  }

  function buildDynamicItinerary(calc, q) {
    if (q.customDaysList && q.customDaysList.length > 0) {
      return q.customDaysList.map((d) => Object.assign({}, d));
    }
    const base = calc.dest.daysTemplate;
    const targetDays = calc.days;
    const result = [];

    if (targetDays <= base.length) {
      for (let i = 0; i < targetDays - 1; i++) {
        result.push(Object.assign({}, base[i]));
      }
      result.push(Object.assign({}, base[base.length - 1]));
    } else {
      for (let i = 0; i < base.length - 1; i++) {
        result.push(Object.assign({}, base[i]));
      }
      while (result.length < targetDays - 1) {
        const extraIdx = result.length + 1;
        result.push({
          title: `第 ${extraIdx} 天慢遊延伸日：文化庭園茶席體驗 — 溫泉旅館連泊休息`,
          desc: '上午享受溫泉旅館設施與周邊散步，午後安排無障礙美術館或在地農園參觀，步調從容不趕路。',
          meals: '早餐：飯店內用 ／ 午餐：日式旬味御膳 ／ 晚餐：溫泉旅館會席晚宴',
          hotel: '百選溫泉飯店連泊（免整理行李）',
          walk: '輕鬆漫步・約 3,500 步'
        });
      }
      result.push(Object.assign({}, base[base.length - 1]));
    }

    if (!q.includeLuodongShuttle && result.length >= 2) {
      result[0].title = result[0].title.replace(/羅東.*?出發 — |羅東.*?機場 — |羅東.*?高鐵站 — /, '指定機場／高鐵站集合 — ');
      result[result.length - 1].title = result[result.length - 1].title.replace(/ — .*?宜蘭羅東.*/, ' — 抵達機場／高鐵站解散');
    }

    return result;
  }

  /* ------------------------------------------------------------------------
     模組 3：業務議價底線試算
     ------------------------------------------------------------------------ */
  function syncNegotiationBaseFromQuote() {
    const calc = state.lastComputedQuote || calculateTourEconomics(state.quote);
    state.negotiation.actualPax = calc.pax;
    state.negotiation.discountPerPax = 0;
    state.negotiation.freeShuttleAbsorbed = false;
    state.negotiation.freeTipsAbsorbed = false;
    state.negotiation.giftInsure = false;
    state.negotiation.giftVoucher = false;

    document.getElementById('neg-discount-slider').value = '0';
    document.getElementById('neg-pax-slider').value = String(calc.pax);
    document.getElementById('neg-free-shuttle').checked = false;
    document.getElementById('neg-free-tips').checked = false;
    document.getElementById('neg-gift-insure').checked = false;
    document.getElementById('neg-gift-voucher').checked = false;
  }

  function renderNegotiationModule() {
    const baseQuote = state.lastComputedQuote || calculateTourEconomics(state.quote);
    const neg = state.negotiation;
    const actualPax = Math.max(4, Number(neg.actualPax) || baseQuote.pax);

    document.getElementById('neg-base-pax-txt').textContent = String(baseQuote.pax);
    document.getElementById('neg-discount-label').textContent = '- ' + fmtNTD(neg.discountPerPax) + ' / 人';

    const fixedBusTotal = baseQuote.breakdown.totalLocalBusCost;
    const fixedLeaderTotal = baseQuote.breakdown.totalLeaderDispatch;
    const fixedShuttleTotal = baseQuote.breakdown.shuttleRoundtripTotal;

    const origFixedPerPax =
      baseQuote.breakdown.localBusPerPax +
      baseQuote.breakdown.leaderAmortizedPerPax +
      (state.quote.includeLuodongShuttle ? baseQuote.breakdown.shuttlePerPax : 0);

    const newFixedPerPax =
      Math.round(fixedBusTotal / actualPax) +
      Math.round(fixedLeaderTotal / actualPax) +
      (state.quote.includeLuodongShuttle ? Math.round(fixedShuttleTotal / actualPax) : 0);

    const fixedAmortizationDelta = newFixedPerPax - origFixedPerPax;

    const shuttleAbsorbPerPax = neg.freeShuttleAbsorbed ? Math.round(fixedShuttleTotal / actualPax) : 0;
    const tipsValPerPax = baseQuote.dest.dailyTip * baseQuote.days;
    const tipsAbsorbPerPax = neg.freeTipsAbsorbed ? tipsValPerPax : 0;
    const giftCostPerPax = (neg.giftInsure ? 260 : 0) + (neg.giftVoucher ? 190 : 0);

    document.getElementById('neg-free-shuttle-cost').textContent =
      `依目前 ${actualPax} 人計算，由旅行社吸收接駁每人增加成本 ${fmtNTD(Math.round(fixedShuttleTotal / actualPax))}`;
    document.getElementById('neg-free-tips-cost').textContent =
      `${baseQuote.days} 日服務費由旅行社吸收，每人增加成本 ${fmtNTD(tipsValPerPax)}`;

    const paxDiff = actualPax - baseQuote.pax;
    const paxLabelEl = document.getElementById('neg-actual-pax-label');
    const paxWarnEl = document.getElementById('neg-pax-warning');
    if (paxDiff < 0) {
      paxLabelEl.textContent = `${actualPax} 人（減少 ${Math.abs(paxDiff)} 人，固定車資攤提增加 +${fmtNTD(fixedAmortizationDelta)}/人）`;
      paxLabelEl.style.color = 'var(--danger-text)';
      paxWarnEl.textContent = `提醒：人數由 ${baseQuote.pax} 人減為 ${actualPax} 人，遊覽車、領隊與羅東接駁等固定費用使每人成本增加 ${fmtNTD(fixedAmortizationDelta)}。`;
    } else if (paxDiff > 0) {
      paxLabelEl.textContent = `${actualPax} 人（增加 ${paxDiff} 人，每人攤提減少 ${fmtNTD(Math.abs(fixedAmortizationDelta))}）`;
      paxLabelEl.style.color = 'var(--ok-text)';
      paxWarnEl.textContent = '人數增加可降低每人車資與領隊攤提成本。';
    } else {
      paxLabelEl.textContent = `${actualPax} 人（與原報價基準相同）`;
      paxLabelEl.style.color = 'var(--ink-900)';
      paxWarnEl.textContent = '當出團人數減少但未重新報價時，車資與領隊固定費將壓縮單團毛利。';
    }

    const finalSellingPrice = baseQuote.suggestedPrice - neg.discountPerPax;
    const newSurfaceCost =
      baseQuote.totalCostPerPax +
      fixedAmortizationDelta +
      shuttleAbsorbPerPax +
      tipsAbsorbPerPax +
      giftCostPerPax;

    const backendRebate = baseQuote.breakdown.backendRebatePerPax;
    const newSurfaceUnitGP = finalSellingPrice - newSurfaceCost;
    const newTrueUnitGP = newSurfaceUnitGP + backendRebate;

    const newTotalRevenue = finalSellingPrice * actualPax;
    const newTrueTotalGP = newTrueUnitGP * actualPax;
    const newSurfaceMarginPct = newTotalRevenue > 0 ? ((newSurfaceUnitGP * actualPax) / newTotalRevenue) * 100 : 0;
    const newTrueMarginPct = newTotalRevenue > 0 ? (newTrueTotalGP / newTotalRevenue) * 100 : 0;
    const lostTotalGP = baseQuote.totalGP - newTrueTotalGP;

    const minSafePrice = Math.ceil(((newSurfaceCost - backendRebate) / (1 - 0.135)) / 100) * 100;
    document.getElementById('neg-dad-floor-code').textContent = `最低守住底價：${fmtNTD(minSafePrice)}`;

    document.getElementById('neg-orig-gp').textContent = fmtNTD(baseQuote.totalGP);
    document.getElementById('neg-orig-pct').textContent =
      `原綜合毛利 ${baseQuote.actualMarginPct.toFixed(1)}%（表面 ${baseQuote.surfaceMarginPct.toFixed(1)}%）`;

    const newGpEl = document.getElementById('neg-new-gp');
    const newPctEl = document.getElementById('neg-new-pct');
    newGpEl.textContent = fmtNTD(newTrueTotalGP);
    newPctEl.textContent =
      `新綜合毛利 ${newTrueMarginPct.toFixed(1)}%（表面 ${newSurfaceMarginPct.toFixed(1)}%）`;

    document.getElementById('neg-lost-gp').textContent = (lostTotalGP > 0 ? '- ' : '+ ') + fmtNTD(Math.abs(lostTotalGP));
    document.getElementById('neg-final-price-txt').textContent = `成交價 ${fmtNTD(finalSellingPrice)} / 人`;

    const banner = document.getElementById('neg-traffic-banner');
    const bulbRed = document.getElementById('bulb-red');
    const bulbYellow = document.getElementById('bulb-yellow');
    const bulbGreen = document.getElementById('bulb-green');
    const titleEl = document.getElementById('neg-status-title');
    const descEl = document.getElementById('neg-status-desc');
    const lockBtn = document.getElementById('btn-neg-lock-order');

    bulbRed.classList.remove('on');
    bulbYellow.classList.remove('on');
    bulbGreen.classList.remove('on');
    banner.classList.remove('status-green', 'status-yellow', 'status-red');

    if (newTrueMarginPct >= 16.0) {
      banner.classList.add('status-green');
      bulbGreen.classList.add('on');
      newGpEl.style.color = 'var(--ok-text)';
      newPctEl.style.color = 'var(--ok-text)';
      titleEl.textContent = `綠燈安全區（含退佣綜合毛利 ${newTrueMarginPct.toFixed(1)}% ≥ 16%）：可依此條件簽約出單`;
      descEl.textContent = `表面團費毛利 ${newSurfaceMarginPct.toFixed(1)}%，加計機票與當地退佣 (${fmtNTD(backendRebate)}/人) 後足以支應刷卡手續費與人事管銷。`;
      lockBtn.disabled = false;
      lockBtn.textContent = '確認價格並預覽客戶報價單';
    } else if (newTrueMarginPct >= 12.0) {
      banner.classList.add('status-yellow');
      bulbYellow.classList.add('on');
      newGpEl.style.color = 'var(--warn-text)';
      newPctEl.style.color = 'var(--warn-text)';
      titleEl.textContent = `黃燈注意區（綜合毛利 ${newTrueMarginPct.toFixed(1)}%，介於 12% 至 15.9%）：建議改用替代禮遇`;
      descEl.textContent = '表面團費利潤已薄，建議以「免護照代辦費、旅平險升級、晚宴清酒招待」取代繼續降價。';
      lockBtn.disabled = false;
      lockBtn.textContent = '老闆確認後預覽報價單';
    } else {
      banner.classList.add('status-red');
      bulbRed.classList.add('on');
      newGpEl.style.color = 'var(--danger-text)';
      newPctEl.style.color = 'var(--danger-text)';
      titleEl.textContent = `紅燈底線警示（綜合毛利僅 ${newTrueMarginPct.toFixed(1)}% 低於 12% 底線）：暫停出單`;
      descEl.textContent = '加計退佣後仍不敷刷卡手續費與員工薪資管銷成本，系統已鎖定報價單產出，請套用下方替代方案。';
      lockBtn.disabled = true;
      lockBtn.textContent = '低於 12% 底線已鎖定';
    }

    document.getElementById('neg-erosion-detail').innerHTML = `
      <div style="font-weight:600;color:var(--ink-900);margin-bottom:4px;">單客毛利變動拆解（原單客毛利 ${fmtNTD(baseQuote.trueUnitGP)} → 調整後 ${fmtNTD(newTrueUnitGP)}）：</div>
      <div class="num" style="display:flex;flex-wrap:wrap;gap:14px;color:var(--ink-700);">
        <span>現金折價：<strong>-${fmtNTD(neg.discountPerPax)}</strong></span>
        <span>人數攤提變動：<strong>${fixedAmortizationDelta >= 0 ? '-' + fmtNTD(fixedAmortizationDelta) : '+' + fmtNTD(Math.abs(fixedAmortizationDelta))}</strong></span>
        <span>吸收接駁與小費：<strong>-${fmtNTD(shuttleAbsorbPerPax + tipsAbsorbPerPax)}</strong></span>
        <span style="color:var(--ok-text);">後端退佣回扣：<strong>+${fmtNTD(backendRebate)}</strong></span>
      </div>
    `;

    renderNegotiationScripts(baseQuote, actualPax, newTrueTotalGP);
  }

  function renderNegotiationScripts(baseQuote, actualPax, currentNegotiatedGP) {
    const scriptsContainer = document.getElementById('neg-ai-scripts-list');

    const strat1TotalGP = (baseQuote.trueUnitGP - 260 - 190) * baseQuote.pax;
    const savedVsCurrent1 = Math.max(0, strat1TotalGP - currentNegotiatedGP);

    const strat2TotalGP = (baseQuote.trueUnitGP - 300 - 260) * actualPax;
    const savedVsCurrent2 = Math.max(0, strat2TotalGP - currentNegotiatedGP);

    const scripts = [
      {
        tag: '方案一：針對要求減價或免小費之公會與熟客',
        title: '維持團費原價，改贈「門市護照免代辦費（省 $300）＋ 1,000 萬旅平險升級 ＋ 首晚清酒佐餐」',
        costInfo: '旅行社實際增加成本約 NT$ 450/人，客戶感受價值超過 NT$ 2,000/人',
        savedText: savedVsCurrent1 > 0 ? `較目前議價多保留 ${fmtNTD(savedVsCurrent1)} 毛利` : '維持綠燈穩健毛利',
        lineScript: '理事長／大哥您好，富元在羅東高中對面經營 28 年，這團安排百選溫泉飯店且全程不進強迫購物站，團費已經按同業實價估算了。為了感謝鄉親支持，我們不減住宿餐食標準，另外幫大家爭取三項禮遇：第一，團員若需換辦護照，來門市一律免收 300 元代辦費；第二，全團免費升級 1,000 萬海外旅平險加不便險；第三，首晚溫泉宴會廳特別準備日本清酒招待大家佐餐。若您同意，我先幫大家把團體機位與近電梯房保留下來。',
        applyAction: 'apply_gift_combo'
      },
      {
        tag: '方案二：針對出團人數減少（如 16 人減至 12 人）之情況',
        title: '約定早鳥訂金折 NT$ 300 並協助公開湊滿餘額，守住遊覽車與領隊攤提成本',
        costInfo: '透過門市與 LINE 名單補齊剩餘席次，避免少數人分攤整車固定車資',
        savedText: savedVsCurrent2 > 0 ? `避免人數減少虧損，挽回 ${fmtNTD(savedVsCurrent2)}` : '平衡車資攤提成本',
        lineScript: '團長跟您說明一下，日本當地巴士與台灣領隊出差費是整團固定攤提的，若由 16 人減為 12 人，光車資每人成本就會增加將近兩千元。建議我們先按原價收訂金保留賞楓機位，本週五前付訂每位先享早鳥折抵 300 元並升級 1,000 萬旅平險；剩餘 4 個名額由我們門市協助找宜蘭鄉親補齊，只要湊滿 16 人就免費招待羅東至桃園機場來回專車接送。',
        applyAction: 'apply_earlybird_safe'
      }
    ];

    scriptsContainer.innerHTML = scripts.map((s, idx) => `
      <div class="script-item">
        <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;flex-wrap:wrap;">
          <span style="font-size:0.78rem;font-weight:600;color:var(--brand-ochre);">${escapeHtml(s.tag)}</span>
          <span class="num" style="font-size:0.8rem;font-weight:600;color:var(--ok-text);">${escapeHtml(s.savedText)}</span>
        </div>
        <div style="font-weight:700;color:var(--ink-900);margin-top:4px;font-size:0.92rem;">${escapeHtml(s.title)}</div>
        <div style="font-size:0.79rem;color:var(--ink-500);margin-top:2px;">${escapeHtml(s.costInfo)}</div>
        <div class="script-text">${escapeHtml(s.lineScript)}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-ochre btn-sm" data-apply-script="${s.applyAction}">套用此替代方案條件</button>
          <button type="button" class="btn btn-outline btn-sm" data-copy-script="${idx}">複製回覆文字</button>
        </div>
      </div>
    `).join('');

    scriptsContainer.querySelectorAll('[data-apply-script]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.applyScript;
        if (action === 'apply_gift_combo') {
          state.negotiation.discountPerPax = 0;
          state.negotiation.actualPax = baseQuote.pax;
          state.negotiation.freeShuttleAbsorbed = false;
          state.negotiation.freeTipsAbsorbed = false;
          state.negotiation.giftInsure = true;
          state.negotiation.giftVoucher = true;
        } else {
          state.negotiation.discountPerPax = 300;
          state.negotiation.actualPax = baseQuote.pax;
          state.negotiation.freeShuttleAbsorbed = false;
          state.negotiation.freeTipsAbsorbed = false;
          state.negotiation.giftInsure = true;
          state.negotiation.giftVoucher = false;
        }
        document.getElementById('neg-discount-slider').value = String(state.negotiation.discountPerPax);
        document.getElementById('neg-pax-slider').value = String(state.negotiation.actualPax);
        document.getElementById('neg-free-shuttle').checked = false;
        document.getElementById('neg-free-tips').checked = false;
        document.getElementById('neg-gift-insure').checked = state.negotiation.giftInsure;
        document.getElementById('neg-gift-voucher').checked = state.negotiation.giftVoucher;
        renderNegotiationModule();
        showToast('已套用替代讓利方案，綜合毛利已回到安全區間');
      });
    });

    scriptsContainer.querySelectorAll('[data-copy-script]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.copyScript);
        copyToClipboard(scripts[idx].lineScript, '已複製溝通話術文字');
      });
    });
  }

  /* ------------------------------------------------------------------------
     模組 4：近期出團收訂進度與催團文案
     ------------------------------------------------------------------------ */
  function renderRadarModule() {
    const listEl = document.getElementById('radar-tours-list');

    const filtered = state.radarTours.filter((t) => {
      if (state.radarFilter === 'closing') return t.booked < t.target;
      if (state.radarFilter === 'guaranteed') return t.booked >= t.target;
      return true;
    });

    listEl.innerHTML = filtered.map((t) => {
      const pct = Math.min(100, Math.round((t.booked / t.target) * 100));
      const diff = Math.max(0, t.target - t.booked);
      const isSelected = t.id === state.selectedRadarId;

      let statusHtml = '';
      if (diff === 0) {
        statusHtml = `<span class="status-label ok">已達門檻保證出團 (${pct}%)</span>`;
      } else if (pct >= 70) {
        statusHtml = `<span class="status-label warn">差 ${diff} 人成團 (${pct}%)</span>`;
      } else {
        statusHtml = `<span class="status-label danger">收訂中・差 ${diff} 人成團 (${pct}%)</span>`;
      }

      return `
        <div class="radar-item ${isSelected ? 'selected' : ''}" data-tour-id="${t.id}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="num" style="font-size:0.8rem;font-weight:600;color:var(--ink-500);">團號 ${t.id} ｜ 出發日：${t.date}</span>
            ${statusHtml}
          </div>
          <div style="display:flex;justify-content:space-between;align-items:baseline;margin-top:5px;gap:10px;flex-wrap:wrap;">
            <h4 style="margin:0;font-size:0.98rem;color:var(--ink-900);">${escapeHtml(t.title)}</h4>
            <strong class="num" style="color:var(--brand-ochre);">${fmtNTD(t.price)} / 人</strong>
          </div>
          <div style="font-size:0.8rem;color:var(--ink-500);margin-top:3px;">
            ${escapeHtml(t.engine)} ｜ 聯絡代表：${escapeHtml(t.leader)} <span class="internal-secret">｜ 預估綜合毛利 <strong class="num">${t.marginPct}%</strong></span>
          </div>

          <div class="progress-track" style="margin:9px 0 7px 0;">
            <div class="progress-fill ${diff === 0 ? 'ok' : 'ochre'}" style="width:${pct}%;"></div>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="num" style="font-size:0.83rem;font-weight:600;color:var(--ink-900);">
              目前收訂：${t.booked} / ${t.target} 人門檻（上限 ${t.max} 人）
            </span>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn btn-outline btn-sm" data-add-pax="${t.id}" ${t.booked >= t.max ? 'disabled' : ''}>
                模擬收訂 +1 人
              </button>
              <button type="button" class="btn btn-primary btn-sm" data-select-radar="${t.id}">
                產生催團文案
              </button>
            </div>
          </div>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('.radar-item').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('[data-add-pax]')) return;
        state.selectedRadarId = card.dataset.tourId;
        document.getElementById('radar-push-feedback').style.display = 'none';
        renderRadarModule();
      });
    });

    listEl.querySelectorAll('[data-add-pax]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.dataset.addPax;
        const tour = state.radarTours.find((x) => x.id === id);
        if (tour && tour.booked < tour.max) {
          tour.booked += 1;
          state.selectedRadarId = tour.id;
          const left = Math.max(0, tour.target - tour.booked);
          showToast(
            left === 0
              ? `${tour.title} 已收訂 ${tour.booked}/${tour.target} 人，達保證出團門檻`
              : `已新增 1 名收訂，目前 ${tour.booked}/${tour.target} 人，尚差 ${left} 人成團`
          );
          renderRadarModule();
        }
      });
    });

    renderRadarCampaignCopy();
  }

  function renderRadarCampaignCopy() {
    const tour = state.radarTours.find((t) => t.id === state.selectedRadarId) || state.radarTours[0];
    const seatsLeft = Math.max(0, tour.target - tour.booked);
    const extraLeft = Math.max(0, tour.max - tour.booked);
    const pct = Math.min(100, Math.round((tour.booked / tour.target) * 100));
    const signupUrl = `http://localhost:8899/?tour=${tour.id}&channel=${state.radarChannel}#booking`;

    document.getElementById('radar-gen-title').textContent =
      seatsLeft > 0
        ? `【差 ${seatsLeft} 人成團】招攬文案｜${tour.date} 出發`
        : `【已保證出團・尚餘 ${extraLeft} 席】招攬文案｜${tour.date} 出發`;
    document.getElementById('radar-gen-subtitle').textContent = `建議發送對象：${tour.audienceTag}`;
    document.getElementById('radar-signup-url').value = signupUrl;

    let copyText = '';
    if (state.radarChannel === 'line') {
      copyText = seatsLeft > 0
        ? `【富元旅遊・近期出團席次通知】\n` +
          `您好，近期詢問度高的《${tour.title}》（${tour.date} 出發）\n` +
          `目前已收訂 ${tour.booked} 位（進度 ${pct}%），再 ${seatsLeft} 位即達門檻保證出團。\n\n` +
          `行程重點安排：\n` +
          `・宜蘭羅東公正路 353 號門市專車來回接送桃園機場，免自行搬行李轉車\n` +
          `・全程不進強迫購物站，住宿優先安排近電梯溫泉飯店\n` +
          `・本梯次優惠：${tour.earlyBirdOffer}\n\n` +
          `每人團費：${fmtNTD(tour.price)}（含稅金與服務費）\n` +
          `詳細每日行程與線上保留名額請見官網：\n${signupUrl}\n` +
          `亦可直接回覆本訊息或來電 03-9616980 由專人為您說明。`
        : `【富元旅遊・保證出團最後席次通知】\n` +
          `《${tour.title}》（${tour.date} 出發）目前已收訂 ${tour.booked} 位，確定如期出發。\n` +
          `同團尚有最後 ${extraLeft} 個名額，含羅東門市專車來回接機。\n` +
          `本梯次禮遇：${tour.earlyBirdOffer}\n` +
          `官網行程與線上報名連結：\n${signupUrl}`;
    } else if (state.radarChannel === 'fb') {
      copyText = seatsLeft > 0
        ? `【宜蘭羅東出團進度公告｜${tour.date} 出發《${tour.title}》差 ${seatsLeft} 位保證成團】\n` +
          `許多宜蘭鄉親想帶長輩去日本東北或九州泡溫泉，自己安排自由行轉乘火車搬行李往往太累；報名一般湊團又擔心人數不足臨時取消。\n\n` +
          `富元旅行社（羅東高中正對面、在地經營 28 年甲種旅行社）公開本團目前收訂狀況：\n` +
          `・出發日期：${tour.date}\n` +
          `・目前人數：已收訂 ${tour.booked} 位／滿 ${tour.target} 位即保證出團（僅差 ${seatsLeft} 位）\n` +
          `・專屬接駁：羅東公正路 353 號 1 樓門市專車直上國五接送桃園機場\n` +
          `・早鳥禮遇：${tour.earlyBirdOffer}\n\n` +
          `歡迎夫妻同行或親友結伴參加，歡迎親臨羅東高中對面門市索取大字紙本行程表，或點選官網查看完整內容：\n${signupUrl}`
        : `【保證出團公告｜${tour.date}《${tour.title}》確定出發，釋出最後 ${extraLeft} 席】\n` +
          `感謝宜蘭鄉親支持，本梯次已滿 ${tour.booked} 位確定出團，不必擔心流團問題。\n` +
          `每人 ${fmtNTD(tour.price)} 含羅東專車機場接送與全程領隊服務費，線上查看行程與報名：\n${signupUrl}`;
    } else {
      copyText =
        `帶爸媽出國泡湯賞景，從羅東上車就有人照顧。\n` +
        `路線：${tour.title}（${tour.date} 出發）\n` +
        `進度：目前已收訂 ${tour.booked}/${tour.target} 位` +
        (seatsLeft > 0 ? `，再 ${seatsLeft} 位保證出團\n` : `，已確定成團尚餘 ${extraLeft} 席\n`) +
        `特色：羅東門市專車接送桃機 ／ 平緩步道不趕路 ／ 不進強迫購物站\n` +
        `優惠：${tour.earlyBirdOffer}\n` +
        `官網完整行程與報名連結：${signupUrl}`;
    }

    document.getElementById('radar-copy-output').textContent = copyText;
  }

  /* ------------------------------------------------------------------------
     模組 5：客戶資料整理與手機長輩大字版報價單預覽
     ------------------------------------------------------------------------ */
  function parseLegacyCrmText(rawText) {
    const text = String(rawText || '').trim();

    let name = '宜蘭貴賓';
    const cleanedForName = text.replace(/羅東高中|羅東鎮|羅東|宜蘭縣|宜蘭市|張家界/g, ' ');
    const namePatterns = [
      /([王林陳張李黃吳蔡楊許鄭謝郭洪邱曾廖賴徐周葉蘇莊呂江何蕭羅高潘簡朱鍾游詹胡施沈余盧梁趙顏柯翁魏孫戴范方宋鄧杜傅侯曹薛丁卓馬阮董唐劉][\u4e00-\u9fa5]{1,2}(?:大哥夫婦|理事長|老師|大姐|大哥|主委|團長|媽媽|先生|小姐|賢伉儷|夫婦))/,
      /聯絡人[:：]?\s*([\u4e00-\u9fa5]{2,6})/,
      /([王林陳張李黃吳蔡楊許鄭謝郭洪邱曾廖賴徐周葉蘇莊呂江何蕭高潘簡朱鍾游詹][\u4e00-\u9fa5]{1,2})/
    ];
    for (const re of namePatterns) {
      const m = cleanedForName.match(re);
      if (m) {
        name = m[1];
        break;
      }
    }

    const phoneMatch = text.match(/(09\d{2}[-\s]?\d{3}[-\s]?\d{3}|03[-\s]?\d{6,7})/);
    const phone = phoneMatch ? phoneMatch[1] : '待補聯絡電話';

    const townMatch = text.match(/(羅東鎮?|宜蘭市?|冬山鄉?|五結鄉?|礁溪鄉?|頭城鎮?|蘇澳鎮?|員山鄉?|三星鄉?|壯圍鄉?)/);
    const township = townMatch ? townMatch[1] : '宜蘭生活圈';

    const paxMatch = text.match(/共?\s*(\d{1,2})\s*(?:人|位|本)/);
    const paxCount = paxMatch ? Number(paxMatch[1]) : 2;

    const ageMatches = [...text.matchAll(/(\d{2})\s*歲/g)].map((m) => Number(m[1]));
    let ageProfile = '熟齡家庭與公會客群';
    if (ageMatches.length > 0) {
      const maxAge = Math.max(...ageMatches);
      const minAge = Math.min(...ageMatches);
      ageProfile = minAge === maxAge ? `${maxAge} 歲長輩客群` : `${minAge} 至 ${maxAge} 歲同行貴賓`;
    }

    const dietItems = [];
    if (/早齋/.test(text)) dietItems.push('早齋（早餐素食）');
    if (/全素|純素/.test(text)) dietItems.push('全素（不吃五辛蛋奶）');
    if (/蛋奶素/.test(text)) dietItems.push('蛋奶素');
    if (/不吃牛|忌牛/.test(text)) dietItems.push('不吃牛肉');
    if (/不吃豬/.test(text)) dietItems.push('不吃豬肉');
    if (/蝦蟹|海鮮過敏|甲殼/.test(text)) dietItems.push('蝦蟹甲殼類過敏');
    const dietary = dietItems.length > 0 ? dietItems.join('、') : '一般飲食（無特殊忌口）';

    const mobItems = [];
    if (/膝蓋|開過刀|少走|不能走太多|階梯|樓梯|百龍電梯/.test(text)) mobItems.push('膝蓋不便（避開階梯、優先安排電梯纜車）');
    if (/電梯|洋室/.test(text)) mobItems.push('指定近電梯房／洋室雙床房');
    if (/專車|接送|羅東直接/.test(text)) mobItems.push('需羅東至桃園機場來回專車接駁');
    if (/A高規版|雙方案|理監事會/.test(text)) mobItems.push('公會審核需求：需附 A 高規版與 B 超值版雙報價');
    const taxMatch = text.match(/統編\s*(\d{8})/);
    if (taxMatch) mobItems.push(`需開立代收轉付收據（統編：${taxMatch[1]}）`);
    const mobility = mobItems.length > 0 ? mobItems.join('；') : '一般步行正常、標準雙人房';

    let passportStatus = '待確認護照效期';
    let passportUrgent = false;
    if (/新辦護照|辦4本護照/.test(text)) {
      passportStatus = '一樓門市新辦晶片護照（代辦服務費每本 $300 已收件，新照效期 10 年至 2036 年）';
    } else if (/免看護照|國旅免/.test(text)) {
      passportStatus = '國內旅遊免持護照（請攜帶健保卡與身分證）';
    } else {
      const dateMatch = text.match(/(202\d|203\d)[\/\-年](\d{1,2})(?:[\/\-月](\d{1,2}))?/);
      if (dateMatch) {
        const yr = Number(dateMatch[1]);
        const mo = Number(dateMatch[2]);
        const dy = dateMatch[3] ? Number(dateMatch[3]) : 15;
        const formattedDate = `${yr}/${String(mo).padStart(2, '0')}/${String(dy).padStart(2, '0')}`;
        if (yr < 2027 || (yr === 2027 && mo <= 5)) {
          passportUrgent = true;
          passportStatus = `護照效期至 ${formattedDate}（不足 6 個月，請通知客戶攜帶身分證與照片至羅東高中對面門市辦理換發，代辦費 $300）`;
        } else {
          passportStatus = `護照效期至 ${formattedDate}（滿 6 個月以上，符合出境規定）`;
        }
      }
    }

    const tags = [`${township.replace(/[鎮市鄉]$/, '')}客群`];
    if (/公會|理事長/.test(text)) tags.push('商業公會窗口');
    else if (/羅東高中|教師|家長/.test(text)) tags.push('羅東高中師生家長');
    else tags.push(paxCount <= 8 ? '家庭小包團客群' : '團體召集人');

    if (/東北|楓/.test(text)) tags.push('日本東北賞楓');
    if (/北陸|加賀屋/.test(text)) tags.push('日本北陸溫泉');
    if (/九州/.test(text)) tags.push('日本九州慢旅');
    if (/張家界|大陸/.test(text)) tags.push('大陸無購物線');
    if (dietItems.length > 0) tags.push('特殊餐食備註');
    if (passportUrgent) tags.push('護照換發提醒');

    return {
      name,
      phone,
      township,
      paxCount,
      ageProfile,
      dietary,
      hasDietAlert: dietItems.length > 0,
      mobility,
      passportStatus,
      passportUrgent,
      tags
    };
  }

  function renderCrmParserOutput() {
    const raw = document.getElementById('crm-raw-input').value;
    const parsed = parseLegacyCrmText(raw);
    state.parsedCustomer = parsed;

    const out = document.getElementById('crm-parsed-output');
    out.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <h4 style="margin:0;color:var(--ink-900);font-size:0.96rem;">結構化客戶資料卡</h4>
        <span class="status-label ${parsed.passportUrgent ? 'danger' : 'ok'}">
          ${parsed.passportUrgent ? '護照效期不足 6 個月（需通知換發）' : '證件與聯絡資料正常'}
        </span>
      </div>

      <div class="crm-grid">
        <div class="crm-cell">
          <div class="crm-cell-label">聯絡人姓名與鄉鎮</div>
          <div class="crm-cell-val">${escapeHtml(parsed.name)}（${escapeHtml(parsed.township)}）</div>
        </div>
        <div class="crm-cell">
          <div class="crm-cell-label">聯絡電話與同行人數</div>
          <div class="crm-cell-val num">${escapeHtml(parsed.phone)} ｜ 共 ${parsed.paxCount} 人（${escapeHtml(parsed.ageProfile)}）</div>
        </div>
        <div class="crm-cell ${parsed.hasDietAlert ? 'alert' : ''}">
          <div class="crm-cell-label">飲食禁忌備註（同步航空公司與當地餐廳）</div>
          <div class="crm-cell-val">${escapeHtml(parsed.dietary)}</div>
        </div>
        <div class="crm-cell">
          <div class="crm-cell-label">行動力、房型與報價單需求</div>
          <div class="crm-cell-val">${escapeHtml(parsed.mobility)}</div>
        </div>
        <div class="crm-cell ${parsed.passportUrgent ? 'alert' : ''}" style="grid-column: 1 / -1;">
          <div class="crm-cell-label">護照效期檢查結果</div>
          <div class="crm-cell-val">${escapeHtml(parsed.passportStatus)}</div>
        </div>
      </div>

      <div style="margin-top:12px;">
        <div style="font-size:0.77rem;color:var(--ink-500);margin-bottom:4px;">客戶分類標籤（供日後出團通知篩選）：</div>
        <div>
          ${parsed.tags.map((t) => `<span class="plain-tag">${escapeHtml(t)}</span>`).join('')}
        </div>
      </div>
    `;
  }

  function renderMobileQuotePreview() {
    const calc = state.lastComputedQuote || calculateTourEconomics(state.quote);
    const q = state.quote;
    const cust = state.parsedCustomer || parseLegacyCrmText(CRM_SAMPLES.sample1);
    const dailyList = buildDynamicItinerary(calc, q);

    const activeDiscount = state.negotiation.discountPerPax || 0;
    const displayPrice = calc.suggestedPrice - activeDiscount;

    const screenEl = document.getElementById('customer-phone-screen');
    screenEl.classList.toggle('elder-mode', state.elderMode);

    const toggleBtn = document.getElementById('btn-elder-mode-toggle');
    toggleBtn.classList.toggle('active', state.elderMode);
    toggleBtn.setAttribute('aria-pressed', state.elderMode ? 'true' : 'false');
    toggleBtn.textContent = state.elderMode
      ? '長輩大字閱讀模式：開啟中'
      : '長輩大字閱讀模式：開啟';

    document.getElementById('m-preview-title').textContent = `${calc.displayTitle} ${calc.days} 日`;
    document.getElementById('m-preview-recipient').textContent =
      `致：${cust.township} ${cust.name}（共 ${cust.paxCount} 位貴賓）`;

    const includesList = [];
    if (q.includeLuodongShuttle) includesList.push('羅東門市專車來回接機');
    if (q.includeTips) includesList.push('含全程領隊司機服務費');
    if (q.noShopping) includesList.push('全程不進強迫購物站');
    includesList.push('甲種 500 萬旅責險');

    const bodyEl = document.getElementById('m-preview-body');
    bodyEl.innerHTML = `
      <div style="background:#ffffff;border:1px solid var(--border-strong);border-radius:var(--radius-md);padding:13px 15px;margin-bottom:12px;">
        <div style="font-size:0.84em;color:var(--ink-500);">團體報價（含機場稅金・無隱藏自費）</div>
        <div style="display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:6px;margin-top:3px;">
          <span class="m-price-num num" style="font-size:1.52rem;font-weight:800;color:var(--brand-ochre);">${fmtNTD(displayPrice)} <small style="font-size:0.55em;color:var(--ink-500);">/ 每人</small></span>
          <span style="font-size:0.8em;font-weight:600;color:var(--ok-text);">訂金 NT$ 10,000 保留機位</span>
        </div>
        <div style="margin-top:8px;padding-top:8px;border-top:1px solid var(--border-line);font-size:0.84em;color:var(--ink-700);">
          包含項目：${includesList.map(escapeHtml).join(' ／ ')}
        </div>
      </div>

      <div style="background:var(--brand-ochre-soft);border:1px solid var(--warn-border);border-radius:var(--radius-md);padding:11px 14px;margin-bottom:14px;">
        <div style="font-weight:700;color:var(--ink-900);margin-bottom:4px;">貴賓專屬服務備註（已註記於出團作業單）：</div>
        <div>・餐食安排：${escapeHtml(cust.dietary)}</div>
        <div>・住宿與交通：${escapeHtml(cust.mobility)}</div>
        ${cust.passportUrgent ? `<div style="color:var(--danger-text);font-weight:700;margin-top:4px;">・證件提醒：${escapeHtml(cust.passportStatus)}</div>` : ''}
      </div>

      <div style="font-weight:700;color:var(--ink-900);margin-bottom:8px;">每日行程摘要：</div>
      ${dailyList.map((d, idx) => `
        <div class="m-day-item" style="background:#ffffff;border:1px solid var(--border-line);border-radius:var(--radius-md);padding:11px 13px;margin-bottom:9px;">
          <div style="font-weight:700;color:var(--ink-900);">第 ${idx + 1} 天｜${escapeHtml(d.title)}</div>
          <div style="color:var(--ink-700);margin-top:4px;font-size:0.92em;">${escapeHtml(d.desc)}</div>
          <div style="margin-top:6px;font-size:0.84em;color:var(--ok-text);font-weight:600;">住宿：${escapeHtml(d.hotel)}（${escapeHtml(d.walk)}）</div>
        </div>
      `).join('')}

      <div style="text-align:center;font-size:0.82em;color:var(--ink-500);padding:8px 0 4px 0;">
        富元旅行社有限公司｜羅東鎮公正路 353 號 1 樓（03-9616980）
      </div>
    `;
  }

  function renderSalesBrochureModal() {
    const calc = state.lastComputedQuote || calculateTourEconomics(state.quote);
    const q = state.quote;
    const dailyList = buildDynamicItinerary(calc, q);
    const isCosell = calc.bizMode === 'cosell';

    const includes = [];
    if (q.includeLuodongShuttle) includes.push('宜蘭羅東公正路門市—桃園機場來回專車接送');
    if (q.includeTips) includes.push('全程專業領隊、導遊與駕駛服務費');
    if (q.noShopping) includes.push('全程不進強迫推銷購物站');
    includes.push('500 萬旅行業責任保險暨 20 萬意外醫療保障');

    const priceHtml = isCosell
      ? `<div class="num" style="font-size:1.35rem;font-weight:800;color:var(--brand-ochre);">每人團費：${fmtNTD(calc.suggestedPrice)}（含稅金）</div>`
      : `<div class="num" style="font-size:0.95rem;line-height:1.7;">
           <div><strong>標準推薦報價：${fmtNTD(calc.suggestedPrice)} / 人</strong>（含稅金）</div>
           <div style="color:var(--ink-500);font-size:0.86rem;">公會團體另備 A 高規百選名湯案 ${fmtNTD(calc.planAPrice)}/人 ｜ B 超值精選案 ${fmtNTD(calc.planBPrice)}/人</div>
         </div>`;

    document.getElementById('sales-brochure-content').innerHTML = `
      <div class="brochure-head">
        <div style="display:flex;align-items:center;gap:14px;">
          <div class="brand-mark">
            <svg width="32" height="32" viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M12 10H38C35 13.5 31 14.5 25 14.5H17.5V38H12V10Z" fill="#1B3650"/>
              <path d="M17.5 25.5C20 25.5 22.5 19.2 27.5 19.2C31.5 19.2 33.8 22.8 35.2 23.6C36.8 22.0 38.6 21.4 40.2 22.2C41.2 22.8 41.0 24.6 39.2 25.5H17.5Z" fill="#9E5422"/>
              <path d="M9 40.5C17 38.5 31 38.5 41 40.5" stroke="#1B3650" stroke-width="2" stroke-linecap="round"/>
            </svg>
          </div>
          <div>
            <div id="brochure-modal-title" style="font-size:1.15rem;font-weight:800;color:var(--ink-900);">富元旅行社有限公司　專屬行程說明書</div>
            <div style="font-size:0.82rem;color:var(--ink-500);">創立於 1998 年｜交觀甲第 5968 號・品保協會會員｜宜蘭縣羅東鎮公正路 353 號 1 樓（羅東高中正對面）</div>
          </div>
        </div>
        <div class="num" style="text-align:right;font-size:0.84rem;color:var(--ink-700);white-space:nowrap;flex-shrink:0;">
          <div>服務專線：03-9616980</div>
          <div>規劃人數基準：${calc.pax} 位貴賓</div>
        </div>
      </div>

      <div style="background:var(--bg-muted);border:1px solid var(--border-line);border-radius:var(--radius-md);padding:16px 20px;margin-bottom:20px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:14px;">
        <div>
          <h3 style="margin:0;font-size:1.25rem;color:var(--ink-900);">${escapeHtml(calc.displayTitle)}（共 ${calc.days} 日）</h3>
          <div style="font-size:0.86rem;color:var(--ink-700);margin-top:6px;">包含服務：${includes.map(escapeHtml).join(' ／ ')}</div>
        </div>
        <div>${priceHtml}</div>
      </div>

      <table class="data-table" style="margin-bottom:20px;">
        <thead>
          <tr>
            <th style="width:76px;">天數</th>
            <th>行程內容與動線說明</th>
            <th style="width:240px;">餐食與住宿安排</th>
          </tr>
        </thead>
        <tbody>
          ${dailyList.map((d, idx) => `
            <tr>
              <td class="num" style="font-weight:700;color:var(--brand-ochre);vertical-align:top;">第 ${idx + 1} 天</td>
              <td style="vertical-align:top;">
                <div style="font-weight:700;color:var(--ink-900);margin-bottom:4px;">${escapeHtml(d.title)}</div>
                <div style="font-size:0.85rem;color:var(--ink-700);">${escapeHtml(d.desc)}</div>
              </td>
              <td style="vertical-align:top;font-size:0.82rem;color:var(--ink-700);">
                <div>${escapeHtml(d.meals)}</div>
                <div style="margin-top:4px;font-weight:600;color:var(--ink-900);">住宿：${escapeHtml(d.hotel)}</div>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>

      <div style="font-size:0.83rem;color:var(--ink-500);border-top:1px solid var(--border-line);padding-top:12px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;">
        <span>報名準備資料：護照正本（效期需滿 6 個月以上，門市可代辦換發）及訂金每人 NT$ 10,000。</span>
        <span>富元旅行社｜羅東鎮公正路 353 號 1 樓</span>
      </div>
    `;
  }

  /* ------------------------------------------------------------------------
     事件綁定與初始化
     ------------------------------------------------------------------------ */
  function bindEvents() {
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    document.querySelectorAll('[data-goto-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.gotoTab));
    });

    // 店內成員視角切換
    document.querySelectorAll('#team-role-group .role-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#team-role-group .role-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.activeRole = btn.dataset.role;
        const roleCfg = TEAM_ROLES[state.activeRole];
        state.clientSafeShield = Boolean(roleCfg.privacyShield);
        renderRoleBanner();
        showToast(`已切換為：${roleCfg.badge}`);
      });
    });

    document.getElementById('btn-privacy-shield').addEventListener('click', () => {
      state.clientSafeShield = !state.clientSafeShield;
      renderRoleBanner();
      showToast(state.clientSafeShield ? '已開啟客戶防窺遮罩' : '已關閉客戶防窺遮罩');
    });

    // 模組 1：營運規模與真實人事支出輸入
    document.querySelectorAll('#dash-target-mode .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#dash-target-mode .seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.dashMode = btn.dataset.mode;
        renderDashboard();
      });
    });

    document.getElementById('opex-emp-payroll').addEventListener('input', (e) => {
      state.opex.empPayroll = Math.max(0, Number(e.target.value) || 0);
      renderDashboard();
    });

    document.getElementById('opex-brother-pay').addEventListener('input', (e) => {
      state.opex.brotherPay = Math.max(0, Number(e.target.value) || 0);
      renderDashboard();
    });

    document.getElementById('opex-store-rent').addEventListener('input', (e) => {
      state.opex.storeRent = Math.max(0, Number(e.target.value) || 0);
      renderDashboard();
    });

    document.getElementById('opex-store-admin').addEventListener('input', (e) => {
      state.opex.storeAdmin = Math.max(0, Number(e.target.value) || 0);
      renderDashboard();
    });

    document.getElementById('ad-budget-slider').addEventListener('input', (e) => {
      state.opex.monthlyAdBudget = Number(e.target.value);
      renderDashboard();
    });

    document.getElementById('btn-reset-opex').addEventListener('click', () => {
      state.opex.empPayroll = 1230000;
      state.opex.brotherPay = 180000;
      state.opex.storeRent = 360000;
      state.opex.dadPay = 0;
      state.opex.storeAdmin = 913662;
      state.opex.monthlyAdBudget = 30000;
      document.getElementById('opex-emp-payroll').value = '1230000';
      document.getElementById('opex-brother-pay').value = '180000';
      document.getElementById('opex-store-rent').value = '360000';
      document.getElementById('opex-store-admin').value = '913662';
      document.getElementById('ad-budget-slider').value = '30000';
      renderDashboard();
      showToast('已還原確認之店租、聘僱薪資與固定支出基準');
    });

    // 模組 2：雙模式切換、大盤文字貼上整理與推銷說明書
    document.querySelectorAll('#q-biz-mode-tabs .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#q-biz-mode-tabs .seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.quote.bizMode = btn.dataset.qmode;
        renderQuoteModule();
        syncNegotiationBaseFromQuote();
      });
    });

    document.getElementById('q-cosell-supplier').addEventListener('change', (e) => {
      state.quote.cosellSupplier = e.target.value;
      renderQuoteModule();
    });

    document.getElementById('q-payment-method').addEventListener('change', (e) => {
      state.quote.paymentMethod = e.target.value;
      renderQuoteModule();
      syncNegotiationBaseFromQuote();
    });

    document.getElementById('q-cosell-retail').addEventListener('input', (e) => {
      state.quote.cosellRetailPrice = Number(e.target.value) || 0;
      renderQuoteModule();
      syncNegotiationBaseFromQuote();
    });

    document.getElementById('q-cosell-comm').addEventListener('input', (e) => {
      state.quote.cosellCommission = Number(e.target.value) || 0;
      renderQuoteModule();
      syncNegotiationBaseFromQuote();
    });

    document.querySelectorAll('[data-ws-sample]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.wsSample;
        document.getElementById('ws-raw-input').value = WHOLESALER_SAMPLES[key] || '';
        const parsed = parseWholesalerText(WHOLESALER_SAMPLES[key], state.quote.includeLuodongShuttle);
        if (parsed) {
          state.quote.customTitle = parsed.title;
          state.quote.customDaysList = parsed.daysList;
          state.quote.days = parsed.days;
          renderQuoteModule();
          showToast('已載入大盤行程文字並自動整理為富元專屬行程格式');
        }
      });
    });

    document.getElementById('btn-parse-wholesaler').addEventListener('click', () => {
      const raw = document.getElementById('ws-raw-input').value;
      const parsed = parseWholesalerText(raw, state.quote.includeLuodongShuttle);
      if (!parsed) {
        showToast('請先貼上包含 Day 1 或 第1天 格式之行程文字，或點選上方範例');
        return;
      }
      state.quote.customTitle = parsed.title;
      state.quote.customDaysList = parsed.daysList;
      state.quote.days = parsed.days;
      renderQuoteModule();
      showToast('已去除他社團號字眼並整理為富元標準行程表');
    });

    document.getElementById('btn-clear-wholesaler').addEventListener('click', () => {
      document.getElementById('ws-raw-input').value = '';
      state.quote.customTitle = '';
      state.quote.customDaysList = null;
      renderQuoteModule();
      showToast('已還原為系統內建行程範本');
    });

    const brochureModal = document.getElementById('sales-brochure-modal');
    document.getElementById('btn-open-sales-brochure').addEventListener('click', () => {
      renderSalesBrochureModal();
      brochureModal.classList.add('open');
    });

    document.getElementById('btn-close-brochure').addEventListener('click', () => {
      brochureModal.classList.remove('open');
    });

    brochureModal.addEventListener('click', (e) => {
      if (e.target === brochureModal) brochureModal.classList.remove('open');
    });

    document.getElementById('btn-print-brochure').addEventListener('click', () => {
      window.print();
    });

    // 模組 2：報價控制項
    document.getElementById('q-destination').addEventListener('change', (e) => {
      const destId = e.target.value;
      const dest = DESTINATIONS[destId];
      state.quote.customTitle = '';
      state.quote.customDaysList = null;
      state.quote.destId = destId;
      state.quote.days = dest.defaultDays;
      state.quote.pax = dest.defaultPax;
      state.quote.targetMarginPct = dest.defaultMargin;
      state.quote.localRebatePerPax = dest.defaultLocalRebatePerPax;

      document.getElementById('q-days').value = String(dest.defaultDays);
      document.getElementById('q-pax-slider').value = String(dest.defaultPax);
      document.getElementById('q-margin-slider').value = String(dest.defaultMargin);
      document.getElementById('q-rebate-slider').value = String(dest.defaultLocalRebatePerPax);

      renderQuoteModule();
      syncNegotiationBaseFromQuote();
    });

    document.getElementById('q-days').addEventListener('change', (e) => {
      state.quote.days = Number(e.target.value);
      renderQuoteModule();
      syncNegotiationBaseFromQuote();
    });

    document.getElementById('q-season').addEventListener('change', (e) => {
      state.quote.season = e.target.value;
      renderQuoteModule();
      syncNegotiationBaseFromQuote();
    });

    document.getElementById('q-pax-slider').addEventListener('input', (e) => {
      state.quote.pax = Number(e.target.value);
      renderQuoteModule();
      syncNegotiationBaseFromQuote();
    });

    document.querySelectorAll('#q-pax-presets .preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pax = Number(btn.dataset.pax);
        state.quote.pax = pax;
        document.getElementById('q-pax-slider').value = String(pax);
        renderQuoteModule();
        syncNegotiationBaseFromQuote();
      });
    });

    document.getElementById('q-hotel').addEventListener('change', (e) => {
      state.quote.hotelTier = e.target.value;
      renderQuoteModule();
      syncNegotiationBaseFromQuote();
    });

    document.getElementById('q-margin-slider').addEventListener('input', (e) => {
      state.quote.targetMarginPct = Number(e.target.value);
      renderQuoteModule();
      syncNegotiationBaseFromQuote();
    });

    document.getElementById('q-rebate-slider').addEventListener('input', (e) => {
      state.quote.localRebatePerPax = Number(e.target.value);
      renderQuoteModule();
      syncNegotiationBaseFromQuote();
    });

    document.getElementById('q-luodong-shuttle').addEventListener('change', (e) => {
      state.quote.includeLuodongShuttle = e.target.checked;
      renderQuoteModule();
      syncNegotiationBaseFromQuote();
    });

    document.getElementById('q-include-tips').addEventListener('change', (e) => {
      state.quote.includeTips = e.target.checked;
      renderQuoteModule();
      syncNegotiationBaseFromQuote();
    });

    document.getElementById('q-no-shopping').addEventListener('change', (e) => {
      state.quote.noShopping = e.target.checked;
      renderQuoteModule();
      syncNegotiationBaseFromQuote();
    });

    document.getElementById('btn-copy-ab-proposal').addEventListener('click', () => {
      const c = state.lastComputedQuote;
      const text =
        `【富元旅行社（交觀甲5968號）團體雙方案報價單】\n` +
        `行程路線：${c.dest.title} ${c.days} 日（預估 ${c.pax} 位，含羅東門市專車機場來回接送）\n` +
        `・A 方案（高規百選名湯版）：${fmtNTD(c.planAPrice)} / 人（升等百選名湯一泊二食、獨立包廂晚宴、全程服務費全含）\n` +
        `・B 方案（超值精選標準版）：${fmtNTD(c.planBPrice)} / 人（安排 4 星舒適溫泉飯店、主要景點與接駁相同）\n` +
        `門市地址：宜蘭縣羅東鎮公正路 353 號 1 樓（03-9616980）`;
      copyToClipboard(text, '已複製公會 A/B 雙方案報價文字');
    });

    document.getElementById('btn-quote-to-negotiate').addEventListener('click', () => {
      syncNegotiationBaseFromQuote();
      switchTab('negotiate');
      showToast('已將此團報價帶入議價底線試算');
    });

    document.getElementById('btn-quote-to-elder').addEventListener('click', () => {
      state.elderMode = true;
      switchTab('crm-elder');
      showToast('已開啟客戶手機大字版報價單預覽');
    });

    document.getElementById('btn-copy-quote-text').addEventListener('click', () => {
      const c = state.lastComputedQuote;
      const summary =
        `【富元旅行社 行程報價摘要】\n` +
        `行程：${c.dest.title} ${c.days} 日\n` +
        `人數與車型：${c.pax} 人（${c.vehicle.shortLabel}）\n` +
        `每人團費：${fmtNTD(c.suggestedPrice)}（含稅）\n` +
        `包含項目：${state.quote.includeLuodongShuttle ? '羅東門市專車來回接機、' : ''}${state.quote.includeTips ? '全程領隊司機服務費、' : ''}${state.quote.noShopping ? '全程不進強迫購物站' : ''}`;
      copyToClipboard(summary, '已複製對客報價摘要');
    });

    // 模組 3：議價防線控制項
    document.getElementById('neg-tour-switcher').addEventListener('change', (e) => {
      const destId = e.target.value;
      const dest = DESTINATIONS[destId];
      state.quote.destId = destId;
      state.quote.days = dest.defaultDays;
      state.quote.pax = dest.defaultPax;
      state.quote.targetMarginPct = dest.defaultMargin;
      state.quote.localRebatePerPax = dest.defaultLocalRebatePerPax;
      document.getElementById('q-destination').value = destId;
      document.getElementById('q-days').value = String(dest.defaultDays);
      document.getElementById('q-pax-slider').value = String(dest.defaultPax);
      document.getElementById('q-margin-slider').value = String(dest.defaultMargin);
      document.getElementById('q-rebate-slider').value = String(dest.defaultLocalRebatePerPax);
      renderQuoteModule();
      syncNegotiationBaseFromQuote();
      renderNegotiationModule();
    });

    document.getElementById('neg-discount-slider').addEventListener('input', (e) => {
      state.negotiation.discountPerPax = Number(e.target.value);
      renderNegotiationModule();
    });

    document.getElementById('neg-pax-slider').addEventListener('input', (e) => {
      state.negotiation.actualPax = Number(e.target.value);
      renderNegotiationModule();
    });

    document.getElementById('neg-free-shuttle').addEventListener('change', (e) => {
      state.negotiation.freeShuttleAbsorbed = e.target.checked;
      renderNegotiationModule();
    });

    document.getElementById('neg-free-tips').addEventListener('change', (e) => {
      state.negotiation.freeTipsAbsorbed = e.target.checked;
      renderNegotiationModule();
    });

    document.getElementById('neg-gift-insure').addEventListener('change', (e) => {
      state.negotiation.giftInsure = e.target.checked;
      renderNegotiationModule();
    });

    document.getElementById('neg-gift-voucher').addEventListener('change', (e) => {
      state.negotiation.giftVoucher = e.target.checked;
      renderNegotiationModule();
    });

    document.querySelectorAll('[data-neg-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.dataset.negPreset;
        const basePax = (state.lastComputedQuote && state.lastComputedQuote.pax) || 16;
        if (preset === 'cut1000') {
          state.negotiation.discountPerPax = 1000;
          state.negotiation.actualPax = basePax;
          state.negotiation.freeShuttleAbsorbed = false;
          state.negotiation.freeTipsAbsorbed = false;
        } else if (preset === 'drop12shuttle') {
          state.negotiation.discountPerPax = 600;
          state.negotiation.actualPax = Math.max(4, basePax >= 14 ? 12 : basePax - 2);
          state.negotiation.freeShuttleAbsorbed = true;
          state.negotiation.freeTipsAbsorbed = false;
        } else if (preset === 'notips1500') {
          state.negotiation.discountPerPax = 2500;
          state.negotiation.actualPax = Math.max(4, basePax - 3);
          state.negotiation.freeShuttleAbsorbed = true;
          state.negotiation.freeTipsAbsorbed = true;
        } else {
          syncNegotiationBaseFromQuote();
        }
        state.negotiation.giftInsure = false;
        state.negotiation.giftVoucher = false;
        document.getElementById('neg-discount-slider').value = String(state.negotiation.discountPerPax);
        document.getElementById('neg-pax-slider').value = String(state.negotiation.actualPax);
        document.getElementById('neg-free-shuttle').checked = state.negotiation.freeShuttleAbsorbed;
        document.getElementById('neg-free-tips').checked = state.negotiation.freeTipsAbsorbed;
        document.getElementById('neg-gift-insure').checked = false;
        document.getElementById('neg-gift-voucher').checked = false;
        renderNegotiationModule();
      });
    });

    document.getElementById('btn-neg-lock-order').addEventListener('click', () => {
      switchTab('crm-elder');
      showToast('已確認價格並更新客戶端電子報價單');
    });

    // 模組 4：近期出團與催團文案
    document.querySelectorAll('#radar-filter-group .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#radar-filter-group .seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.radarFilter = btn.dataset.filter;
        renderRadarModule();
      });
    });

    document.querySelectorAll('#radar-channel-tabs .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#radar-channel-tabs .seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.radarChannel = btn.dataset.channel;
        renderRadarCampaignCopy();
      });
    });

    document.getElementById('btn-copy-radar-url').addEventListener('click', () => {
      copyToClipboard(document.getElementById('radar-signup-url').value, '已複製官網報名網址');
    });

    document.getElementById('btn-copy-radar-post').addEventListener('click', () => {
      copyToClipboard(document.getElementById('radar-copy-output').textContent, '已複製招攬文案與報名網址');
    });

    document.getElementById('btn-dispatch-line-push').addEventListener('click', () => {
      const tour = state.radarTours.find((t) => t.id === state.selectedRadarId) || state.radarTours[0];
      const fb = document.getElementById('radar-push-feedback');
      fb.style.display = 'block';
      fb.innerHTML =
        `<strong>已建立 LINE 官方帳號分眾推播排程</strong><br/>` +
        `發送對象：${escapeHtml(tour.audienceTag)}（僅針對相符旅遊偏好之聯絡人發送，避免打擾其他客戶）。`;
      showToast('已記錄 LINE 分眾推播排程');
    });

    // 模組 5：門市建檔、舊資料整理與長輩大字預覽
    document.getElementById('btn-walkin-passport-demo').addEventListener('click', () => {
      const walkinText =
        '羅東高中對面一樓門市新辦護照收件：張雅雯媽媽(46歲) 偕父母(71歲、69歲)與孩子共4人辦理新辦護照(代辦服務費每本$300，共收代辦費$1,200) 電話0922-668-198 住羅東鎮公正路 順道詢問寒假帶長輩參加日本九州或東北6人小包團(長輩膝蓋不便需電梯房、母親不吃牛) 新辦護照效期至2036/10正常 希望羅東專車接送機場。';
      document.getElementById('crm-raw-input').value = walkinText;
      document.querySelectorAll('[data-crm-sample]').forEach((b) => b.classList.remove('active'));
      renderCrmParserOutput();
      renderMobileQuotePreview();
      showToast('已帶入門市 4 本護照代辦收件與客戶旅遊需求');
    });

    document.querySelectorAll('[data-crm-sample]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-crm-sample]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const key = btn.dataset.crmSample;
        state.crmCurrentSampleKey = key;
        document.getElementById('crm-raw-input').value = CRM_SAMPLES[key];
        renderCrmParserOutput();
        renderMobileQuotePreview();
      });
    });

    document.getElementById('btn-parse-crm').addEventListener('click', () => {
      renderCrmParserOutput();
      renderMobileQuotePreview();
      showToast('已完成客戶資料解析與整理');
    });

    document.getElementById('btn-sync-crm-to-phone').addEventListener('click', () => {
      renderCrmParserOutput();
      renderMobileQuotePreview();
      showToast('已將客戶餐食與住宿備註更新至手機報價單');
    });

    document.getElementById('btn-elder-mode-toggle').addEventListener('click', () => {
      state.elderMode = !state.elderMode;
      renderMobileQuotePreview();
      showToast(state.elderMode ? '已切換為長輩大字閱讀模式' : '已切換為標準字級');
    });

    document.getElementById('btn-voice-read').addEventListener('click', () => {
      const calc = state.lastComputedQuote || calculateTourEconomics(state.quote);
      const speechText = `富元旅行社您好，門市位於羅東高中正對面公正路353號。為您說明${calc.dest.title}${calc.days}日行程，每人團費新台幣${calc.suggestedPrice}元，包含羅東專車接送桃園機場與全程領隊服務費，可點選下方按鈕透過LINE確認報名。`;
      try {
        if ('speechSynthesis' in window) {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(speechText);
          utter.lang = 'zh-TW';
          utter.rate = 0.92;
          window.speechSynthesis.speak(utter);
          showToast('正在以國語朗讀行程報價摘要');
        } else {
          showToast('語音摘要：' + speechText.slice(0, 34));
        }
      } catch (_) {
        showToast('已啟動語音朗讀功能');
      }
    });

    const lineModal = document.getElementById('line-confirm-modal');
    document.getElementById('btn-open-line-confirm').addEventListener('click', () => {
      const calc = state.lastComputedQuote || calculateTourEconomics(state.quote);
      const cust = state.parsedCustomer || parseLegacyCrmText(CRM_SAMPLES.sample1);
      const activeDiscount = state.negotiation.discountPerPax || 0;
      const displayPrice = calc.suggestedPrice - activeDiscount;

      const msg =
        `富元旅遊您好，我是 ${cust.township} ${cust.name}。\n` +
        `已看過《${calc.dest.title} ${calc.days} 日》電子行程報價單（每人 ${fmtNTD(displayPrice)}），預計報名共 ${cust.paxCount} 位。\n` +
        `同行備註：${cust.dietary} ／ ${cust.mobility}\n` +
        `請協助保留名額並提供訂金繳付方式（或前往公正路 353 號 1 樓門市辦理），謝謝。`;

      document.getElementById('line-modal-message-box').innerText = msg;
      lineModal.classList.add('open');
    });

    document.getElementById('btn-close-line-modal').addEventListener('click', () => {
      lineModal.classList.remove('open');
    });

    lineModal.addEventListener('click', (e) => {
      if (e.target === lineModal) lineModal.classList.remove('open');
    });

    document.getElementById('btn-copy-line-msg').addEventListener('click', () => {
      copyToClipboard(document.getElementById('line-modal-message-box').innerText, '已複製 LINE 報名確認文字');
    });

    document.getElementById('btn-simulate-deposit').addEventListener('click', () => {
      lineModal.classList.remove('open');
      const firstClosing = state.radarTours.find((t) => t.booked < t.target) || state.radarTours[0];
      if (firstClosing && firstClosing.booked < firstClosing.max) {
        firstClosing.booked += 1;
        renderRadarModule();
      }
      showToast('已模擬客戶送出報名確認，近期出團收訂人數已同步加 1');
    });
  }

  function init() {
    document.getElementById('crm-raw-input').value = CRM_SAMPLES.sample1;
    bindEvents();
    renderRoleBanner();
    renderDashboard();
    renderQuoteModule();
    syncNegotiationBaseFromQuote();
    renderNegotiationModule();
    renderRadarModule();
    renderCrmParserOutput();
    renderMobileQuotePreview();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
