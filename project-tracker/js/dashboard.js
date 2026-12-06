// 初期化
    async function initDashboard() {
      const restoredFromStorage = api.lastLoadMeta && api.lastLoadMeta.source === 'stored';
      if (restoredFromStorage) {
        updateConnectionStatus({
          status: 'stored',
          count: api.cache.projects ? api.cache.projects.length : 0,
        });
      }

      // データ存在確認＆自動取得
      await ensureDataLoaded();
      await loadStatistics();

      // 保存データを先に描画できた場合だけ、最新版を背後で取得する。
      if (restoredFromStorage) {
        refreshDashboardInBackground();
      }
    }

    async function refreshDashboardInBackground() {
      try {
        await api.getAllProjects(true);
        await loadStatistics();
      } catch (error) {
        console.warn('Background refresh failed:', error);
      }
    }

    function updateConnectionStatus(detail) {
      const panel = document.getElementById('dataConnection');
      const text = document.getElementById('dataConnectionText');
      const retryButton = document.getElementById('retryDataButton');
      if (!panel || !text || !retryButton) return;

      panel.className = `connection-status is-${detail.status}`;
      retryButton.classList.toggle('hidden', !['stored', 'error'].includes(detail.status));

      const messages = {
        loading: 'GASから最新データを取得しています',
        retrying: `再接続中（${detail.attempt}/${detail.maxRetries}）`,
        online: `最新データに接続済み（${detail.count || 0}件）`,
        stored: `通信不安定：保存データを表示中（${detail.count || 0}件）`,
        error: 'データを取得できませんでした',
      };
      text.textContent = messages[detail.status] || 'データ接続を確認しています';
    }

    async function retryDashboardData() {
      const button = document.getElementById('retryDataButton');
      button.disabled = true;
      try {
        await api.getAllProjects(true);
        await loadStatistics();
      } finally {
        button.disabled = false;
      }
    }

    window.addEventListener('project-api-status', event => updateConnectionStatus(event.detail));
    
    // データが取得されているか確認（初回起動時の自動同期）
    async function ensureDataLoaded() {
      try {
        const projects = await api.getAllProjects();
        console.log('🔍 Data Check:');
        console.log(`  - Projects loaded: ${projects.length}`);
        console.log('  - Expected: ~469 (after CSV parser fix)');
        console.log('  - Old (buggy): 611');
        
        if (projects.length === 0) {
          console.log('⚠️ データが空です。GitHubから取得しています...');
          // 強制リフレッシュ
          api.clearCache();
          await api.getAllProjects(true);
        } else if (projects.length > 500) {
          console.warn('⚠️ プロジェクト数が500を超えています！CSVパーサーの修正が反映されていない可能性があります。');
          console.warn('💡 対処法:');
          console.warn('  1. 5分待ってから再度リロード（Cloudflare Workerのキャッシュが期限切れになる）');
          console.warn('  2. スーパーリロード（Ctrl+Shift+R または Cmd+Shift+R）');
        } else {
          console.log(`✅ ${projects.length}件のデータを確認しました（正常）`);
        }
      } catch (error) {
        console.error('❌ データ確認エラー:', error);
        // エラーでもダッシュボード表示は続行
      }
    }

    // ==========================================
    // Phase 1: 期間比較データ集計ロジック
    // ==========================================
    
    /**
     * 直近3ヵ月の期間を取得（前月確定ローリング）
     * 例：今日が2025/11/9 → 前月=10月 → 直近3ヶ月 = 8月, 9月, 10月
     * 計算方法: 現在月から1ヶ月、2ヶ月、3ヶ月前
     * 
     * 注意: toISOString()はUTCを使うためタイムゾーンでずれる問題があり、
     * ローカルの年月を直接使用する
     */
    function getRecentThreeMonths() {
      const today = new Date();
      const currentYear = today.getFullYear();
      const currentMonth = today.getMonth(); // 0-based (0=Jan, 10=Nov)
      
      console.log('[getRecentThreeMonths] ======== START ========');
      console.log('[getRecentThreeMonths] Today:', today.toString());
      console.log('[getRecentThreeMonths] Current year:', currentYear);
      console.log('[getRecentThreeMonths] Current month (0-based):', currentMonth, '(November=10)');
      
      const months = [];
      // 直近3ヶ月 = 現在月から3ヶ月前、2ヶ月前、1ヶ月前
      for (let i = 3; i >= 1; i--) {
        const d = new Date(currentYear, currentMonth - i, 1);
        // UTC変換を避けて、ローカルの年月を直接使用
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0'); // 1-based, 0埋め
        const monthStr = `${year}-${month}`;
        months.push(monthStr);
        console.log(`[getRecentThreeMonths]   ${i}ヶ月前: year=${year}, month=${d.getMonth() + 1} → ${monthStr}`);
      }
      
      console.log('[getRecentThreeMonths] Result:', months);
      console.log('[getRecentThreeMonths] Expected: [2025-08, 2025-09, 2025-10]');
      console.log('[getRecentThreeMonths] ======== END ========');
      return months;
    }
    
    /**
     * 昨年同時期の3ヵ月を取得
     */
    function getYoYThreeMonths() {
      const recentMonths = getRecentThreeMonths();
      return recentMonths.map(month => {
        const [year, m] = month.split('-');
        return `${parseInt(year) - 1}-${m}`;
      });
    }
    
    /**
     * 直近6ヵ月の期間を取得（スパークライン用）
     */
    function getRecentSixMonths() {
      const today = new Date();
      const currentYear = today.getFullYear();
      const currentMonth = today.getMonth();

      const months = [];
      for (let i = 6; i >= 1; i--) {
        const d = new Date(currentYear, currentMonth - i, 1);
        // UTC変換を避けて、ローカルの年月を直接使用
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0');
        months.push(`${year}-${month}`);
      }
      return months;
    }

    /**
     * 直近12ヵ月の期間を取得
     */
    function getRecentTwelveMonths() {
      const today = new Date();
      const currentYear = today.getFullYear();
      const currentMonth = today.getMonth();

      const months = [];
      for (let i = 12; i >= 1; i--) {
        const d = new Date(currentYear, currentMonth - i, 1);
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0');
        months.push(`${year}-${month}`);
      }
      return months;
    }

    /**
     * 昨年同時期の12ヵ月を取得
     */
    function getYoYTwelveMonths() {
      return getRecentTwelveMonths().map(month => {
        const [year, m] = month.split('-');
        return `${parseInt(year) - 1}-${m}`;
      });
    }
    
    /**
     * プロジェクトを月別に集計
     * 
     * config.js の AGGREGATION_CONFIG から除外ルールとキーワードを読み込み
     */
    function aggregateByMonth(projects, fieldName) {
      const monthlyData = {};
      
      // config.js から設定を取得
      const EXACT_EXCLUDE_VALUES = window.AGGREGATION_CONFIG?.EXACT_EXCLUDE_VALUES || [];
      const SPECIALTY_KEYWORDS = window.AGGREGATION_CONFIG?.SPECIALTY_KEYWORDS || [];
      
      projects.forEach(project => {
        // 実施年月をパース
        let month = null;
        if (project.implementationDate) {
          const dateStr = project.implementationDate.trim();
          
          // パターン1: yyyy/mm または yyyy/mm/dd 形式
          if (/^\d{4}\/\d{1,2}/.test(dateStr)) {
            const parts = dateStr.split('/');
            const year = parts[0];
            const m = parts[1].padStart(2, '0');
            month = `${year}-${m}`;
          }
          // パターン2: yyyy-mm または yyyy-mm-dd 形式
          else if (/^\d{4}-\d{1,2}/.test(dateStr)) {
            const parts = dateStr.split('-');
            const year = parts[0];
            const m = parts[1].padStart(2, '0');
            month = `${year}-${m}`;
          }
          // パターン3: yyyy/m（スラッシュのみ、日付なし）
          else if (/^\d{4}\/\d{1,2}$/.test(dateStr)) {
            const parts = dateStr.split('/');
            const year = parts[0];
            const m = parts[1].padStart(2, '0');
            month = `${year}-${m}`;
          }
          // パターン4: その他の形式（Date()でパース試行）
          else {
            const date = new Date(dateStr);
            if (!isNaN(date.getTime())) {
              month = date.toISOString().substring(0, 7);
            }
          }
        }
        
        if (!month) return; // 日付が不正な場合はスキップ
        
        let fieldValue = project[fieldName];
        if (!fieldValue || fieldValue.trim() === '') return; // 空の値はスキップ
        
        fieldValue = fieldValue.trim();
        
        // 診療科フィールドの場合は、非診療科の値を除外
        if (fieldName === 'specialty') {
          // 完全一致での除外チェック（「医師」単体は除外、「内科医」は許可）
          if (EXACT_EXCLUDE_VALUES.includes(fieldValue)) {
            console.log(`Excluding exact match: "${fieldValue}"`);
            return; // 非診療科の値はスキップ
          }
          
          // 診療科キーワードが含まれているかチェック（部分一致）
          const hasSpecialtyKeyword = SPECIALTY_KEYWORDS.some(keyword => 
            fieldValue.includes(keyword)
          );
          
          // 診療科キーワードが含まれていない場合もスキップ
          if (!hasSpecialtyKeyword) {
            console.log(`Skipping non-specialty value: "${fieldValue}"`);
            return;
          }
          
          console.log(`Including specialty: "${fieldValue}"`);
        }
        
        if (!monthlyData[month]) {
          monthlyData[month] = {};
        }
        if (!monthlyData[month][fieldValue]) {
          monthlyData[month][fieldValue] = 0;
        }
        monthlyData[month][fieldValue]++;
      });
      
      return monthlyData;
    }
    
    /**
     * 期間比較データを生成
     */
    function generateComparisonData(projects, fieldName, options = {}) {
      console.log(`generateComparisonData for ${fieldName}:`, {
        totalProjects: projects.length,
        sampleDates: projects.slice(0, 5).map(p => p.implementationDate)
      });

      const monthlyData = aggregateByMonth(projects, fieldName);
      console.log(`Monthly data for ${fieldName}:`, Object.keys(monthlyData).sort());

      const {
        recentMonths = getRecentThreeMonths(),
        yoyMonths = getYoYThreeMonths(),
        sparklineMonths = getRecentSixMonths(),
        filterFn
      } = options;

      console.log(`Periods:`, { recentMonths, yoyMonths });

      // 直近3ヵ月の集計
      const currData = {};
      recentMonths.forEach(month => {
        if (monthlyData[month]) {
          console.log(`  ${month} data:`, monthlyData[month]);
          Object.entries(monthlyData[month]).forEach(([key, count]) => {
            currData[key] = (currData[key] || 0) + count;
          });
        }
      });
      
      console.log(`Current period (${fieldName}) aggregated data:`, currData);
      
      // 昨年同時期の集計
      const prevData = {};
      yoyMonths.forEach(month => {
        if (monthlyData[month]) {
          console.log(`  ${month} data (YoY):`, monthlyData[month]);
          Object.entries(monthlyData[month]).forEach(([key, count]) => {
            prevData[key] = (prevData[key] || 0) + count;
          });
        }
      });
      
      console.log(`Previous period (${fieldName}) aggregated data:`, prevData);
      
      // 直近6ヵ月の月別推移（スパークライン用）
      const sparklineData = {};
      sparklineMonths.forEach(month => {
        if (monthlyData[month]) {
          Object.entries(monthlyData[month]).forEach(([key, count]) => {
            if (!sparklineData[key]) sparklineData[key] = [];
            sparklineData[key].push(count);
          });
        }
      });

      // 比較データを生成
      const allKeys = new Set([...Object.keys(currData), ...Object.keys(prevData)]);
      const comparison = [];

      const currTotal = Object.values(currData).reduce((sum, v) => sum + v, 0);
      const prevTotal = Object.values(prevData).reduce((sum, v) => sum + v, 0);

      allKeys.forEach(key => {
        const curr = currData[key] || 0;
        const prev = prevData[key] || 0;
        const delta = curr - prev;
        const yoyPercent = prev > 0 ? ((delta / prev) * 100) : null;

        // 全体に対する構成比
        const currShare = currTotal > 0 ? (curr / currTotal) * 100 : 0;
        const prevShare = prevTotal > 0 ? (prev / prevTotal) * 100 : 0;
        const shareDelta = currShare - prevShare;

        comparison.push({
          name: key,
          curr: curr,
          prev: prev,
          delta: delta,
          yoyPercent: yoyPercent,
          currShare: currShare,
          prevShare: prevShare,
          shareDelta: shareDelta,
          sparkline: sparklineData[key] || []
        });
      });
      
      console.log(`${fieldName} comparison before filtering (${comparison.length} items):`, comparison);
      
      // config.js から閾値設定を取得
      const thresholds = window.AGGREGATION_CONFIG?.FILTER_THRESHOLDS || {};
      const fieldThreshold = thresholds[fieldName] || thresholds.default || { prev: 5, curr: 8 };
      
      // ノイズ抑制フィルター：フィールドごとに基準を調整
      const defaultFilter = (item) => {
        return item.prev >= fieldThreshold.prev || item.curr >= fieldThreshold.curr;
      };

      const effectiveFilter = filterFn || defaultFilter;
      const filtered = comparison.filter(effectiveFilter);
      
      console.log(`${fieldName} comparison after filtering (${filtered.length} items):`, filtered);
      
      // 件数順でソート
      filtered.sort((a, b) => b.curr - a.curr);
      
      const result = {
        data: filtered,
        recentPeriod: recentMonths,
        yoyPeriod: yoyMonths,
        currTotal,
        prevTotal
      };
      
      console.log(`${fieldName} final result:`, result);
      
      return result;
    }

    // 統計情報を読み込み
    async function loadStatistics() {
      try {
        const stats = await api.getStats();
        const allProjects = await api.getAllProjects();

        // デバッグログ
        console.log('📊 Dashboard Statistics:');
        console.log('  - Total Projects (from stats):', stats.totalProjects);
        console.log('  - All Projects (direct):', allProjects.length);
        console.log('  - Total Recruits:', stats.totalRecruits);
        console.log('  - Average Recruits:', stats.averageRecruits);
        
        // データがない場合はインポートバナーを表示
        if (stats.totalProjects === 0) {
          document.getElementById('importBanner').classList.remove('hidden');
        }

        // 基本統計
        document.getElementById('totalProjects').textContent = stats.totalProjects;
        document.getElementById('totalRecruits').textContent = stats.totalRecruits.toLocaleString();
        document.getElementById('avgRecruits').textContent = stats.averageRecruits;

        // 今月のプロジェクト数
        const thisMonth = new Date().toISOString().substring(0, 7);
        document.getElementById('thisMonthProjects').textContent = stats.monthlyTrend[thisMonth] || 0;

        // 対象者タイプ別分布 Top 5（過去1年比較）
        const targetTypeComparison = generateComparisonData(allProjects, 'targetType', {
          recentMonths: getRecentTwelveMonths(),
          yoyMonths: getYoYTwelveMonths(),
          filterFn: (item) => item.prev >= 5 || item.curr >= 5
        });
        chartData.targetType = targetTypeComparison; // チャートデータを保存
        renderTargetTypeChartWithComparison(targetTypeComparison);

        // 【新ロジック】疾患カテゴリー Top 5（期間比較）
        const diseaseComparison = generateComparisonData(allProjects, 'diseaseName');
        chartData.disease = diseaseComparison; // チャートデータを保存
        renderDiseaseChartWithComparison(diseaseComparison);

        // 【新ロジック】専門（診療科）Top 5（期間比較）
        const specialtyComparison = generateComparisonData(allProjects, 'specialty');
        chartData.specialty = specialtyComparison; // チャートデータを保存
        renderSpecialtyChartWithComparison(specialtyComparison);

        // 【新ロジック】クライアント Top 5（期間比較）
        const clientComparison = generateComparisonData(allProjects, 'client');
        chartData.client = clientComparison; // チャートデータを保存
        renderClientChartWithComparison(clientComparison);

        // 最近のプロジェクト
        renderRecentProjects(stats.recentProjects);

      } catch (error) {
        console.error('Failed to load statistics:', error);
        updateConnectionStatus({ status: 'error', message: error.message });
      }
    }

    /**
     * 対象者タイプ別分布 Top 5（過去1年比較版）
     */
    function renderTargetTypeChartWithComparison(comparisonResult) {
      const container = document.getElementById('targetTypeChart');
      renderComparisonChart(container, comparisonResult, 'bg-blue-500', {
        currentLabel: '過去1年',
        previousLabel: '前年同期間'
      });
    }

    // ==========================================
    // Phase 2: 期間比較UI（二重バー + Δバッジ）
    // ==========================================
    
    /**
     * 期間比較カードを生成（共通関数）
     */
    function renderComparisonChart(container, comparisonResult, colorClass = 'bg-blue-500', options = {}) {
      const { data, recentPeriod, yoyPeriod, currTotal, prevTotal } = comparisonResult;
      const {
        currentLabel = '直近3ヵ月',
        previousLabel = '昨年同時期'
      } = options;
      
      console.log('renderComparisonChart called:', { 
        dataCount: data.length, 
        currTotal, 
        prevTotal,
        recentPeriod,
        yoyPeriod,
        sampleData: data.slice(0, 3)
      });
      
      container.innerHTML = '';
      
      // 期間表示
      const recentStart = recentPeriod.length > 0 ? recentPeriod[0] : '-';
      const recentEnd = recentPeriod.length > 0 ? recentPeriod[recentPeriod.length - 1] : '-';
      const yoyStart = yoyPeriod.length > 0 ? yoyPeriod[0] : '-';
      const yoyEnd = yoyPeriod.length > 0 ? yoyPeriod[yoyPeriod.length - 1] : '-';
      const periodInfo = `
        <div class="text-xs text-gray-500 mb-3 flex items-center justify-between">
          <span>${currentLabel}: ${recentStart}〜${recentEnd} (${currTotal}件)</span>
          <span>${previousLabel}: ${yoyStart}〜${yoyEnd} (${prevTotal}件)</span>
        </div>
      `;
      container.innerHTML = periodInfo;
      
      if (data.length === 0) {
        container.innerHTML += '<p class="text-gray-500 text-center py-4">データがありません</p>';
        return;
      }
      
      // Top 5のみ表示
      data.slice(0, 5).forEach((item) => {
        const maxCount = Math.max(item.curr, item.prev);
        const currPercent = maxCount > 0 ? (item.curr / maxCount) * 100 : 0;
        const prevPercent = maxCount > 0 ? (item.prev / maxCount) * 100 : 0;
        
        // Δバッジの生成
        let deltaBadge = '';
        if (item.prev === 0) {
          // 新規
          deltaBadge = `<span class="px-2 py-1 bg-purple-100 text-purple-700 text-xs font-semibold rounded">新規</span>`;
        } else if (item.delta > 0) {
          deltaBadge = `<span class="px-2 py-1 bg-green-100 text-green-700 text-xs font-semibold rounded">+${item.delta}件 (+${item.yoyPercent.toFixed(1)}%)</span>`;
        } else if (item.delta < 0) {
          deltaBadge = `<span class="px-2 py-1 bg-red-100 text-red-700 text-xs font-semibold rounded">${item.delta}件 (${item.yoyPercent.toFixed(1)}%)</span>`;
        } else {
          deltaBadge = `<span class="px-2 py-1 bg-gray-100 text-gray-700 text-xs font-semibold rounded">変動なし</span>`;
        }
        
        // 構成比差
        const shareText = item.shareDelta !== 0 
          ? `<span class="text-xs ${item.shareDelta > 0 ? 'text-green-600' : 'text-red-600'}">(${item.shareDelta > 0 ? '+' : ''}${item.shareDelta.toFixed(1)}pt)</span>`
          : '';
        
        container.innerHTML += `
          <div class="mb-4">
            <div class="flex justify-between items-center mb-2">
              <span class="text-sm font-medium text-gray-700">${item.name}</span>
              <div class="flex items-center space-x-2">
                ${deltaBadge}
                ${shareText}
              </div>
            </div>
            <div class="relative">
              <!-- 下地バー（昨年同時期） -->
              <div class="w-full bg-gray-200 rounded-full h-6 mb-1">
                <div class="${colorClass} opacity-30 h-6 rounded-full transition-all duration-500" style="width: ${prevPercent}%"></div>
              </div>
              <!-- 濃色バー（直近3ヵ月） -->
              <div class="w-full absolute top-0 left-0">
                <div class="${colorClass} h-6 rounded-full transition-all duration-500 flex items-center justify-end pr-2" style="width: ${currPercent}%">
                  <span class="text-white text-xs font-bold">${item.curr}件</span>
                </div>
              </div>
            </div>
            <div class="flex justify-between text-xs text-gray-500 mt-1">
              <span>昨年: ${item.prev}件</span>
              <span>構成比: ${item.currShare.toFixed(1)}%</span>
            </div>
          </div>
        `;
      });
    }
    
    /**
     * 疾患カテゴリー Top 5（期間比較版）
     */
    function renderDiseaseChartWithComparison(comparisonResult) {
      const container = document.getElementById('diseaseChart');
      renderComparisonChart(container, comparisonResult, 'bg-red-500');
    }
    
    /**
     * 専門（診療科）Top 5（期間比較版）
     */
    function renderSpecialtyChartWithComparison(comparisonResult) {
      const container = document.getElementById('specialtyChart');
      renderComparisonChart(container, comparisonResult, 'bg-indigo-500');
    }
    
    /**
     * クライアント Top 5（期間比較版）
     */
    function renderClientChartWithComparison(comparisonResult) {
      const container = document.getElementById('clientChart');
      renderComparisonChart(container, comparisonResult, 'bg-yellow-500');
    }

    // クライアント Top 5
    function renderClientChart(clients) {
      const container = document.getElementById('clientChart');
      container.innerHTML = '';

      const sorted = Object.entries(clients)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5);

      if (sorted.length === 0) {
        container.innerHTML = '<p class="text-gray-500 text-center py-4">データがありません</p>';
        return;
      }

      const maxCount = sorted[0][1];
      const colors = ['bg-yellow-500', 'bg-orange-500', 'bg-red-500', 'bg-pink-500', 'bg-purple-500'];

      sorted.forEach(([client, count], index) => {
        const percentage = (count / maxCount) * 100;

        container.innerHTML += `
          <div>
            <div class="flex justify-between mb-1">
              <span class="text-sm font-medium text-gray-700 truncate" title="${client}">${truncate(client, 30)}</span>
              <span class="text-sm text-gray-600">${count}件</span>
            </div>
            <div class="w-full bg-gray-200 rounded-full h-2">
              <div class="${colors[index]} h-2 rounded-full transition-all duration-500" style="width: ${percentage}%"></div>
            </div>
          </div>
        `;
      });
    }

    // 疾患カテゴリー Top 5
    function renderDiseaseChart(diseases) {
      const container = document.getElementById('diseaseChart');
      container.innerHTML = '';

      const sorted = Object.entries(diseases)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5);

      if (sorted.length === 0) {
        container.innerHTML = '<p class="text-gray-500 text-center py-4">データがありません</p>';
        return;
      }

      const maxCount = sorted[0][1];
      const colors = ['bg-red-500', 'bg-orange-500', 'bg-yellow-500', 'bg-green-500', 'bg-blue-500'];

      sorted.forEach(([disease, count], index) => {
        const percentage = (count / maxCount) * 100;

        container.innerHTML += `
          <div>
            <div class="flex justify-between mb-1">
              <span class="text-sm font-medium text-gray-700 truncate" title="${disease}">${truncate(disease, 30)}</span>
              <span class="text-sm text-gray-600">${count}件</span>
            </div>
            <div class="w-full bg-gray-200 rounded-full h-2">
              <div class="${colors[index]} h-2 rounded-full transition-all duration-500" style="width: ${percentage}%"></div>
            </div>
          </div>
        `;
      });
    }

    // 専門（診療科）Top 5
    function renderSpecialtyChart(specialties) {
      const container = document.getElementById('specialtyChart');
      container.innerHTML = '';

      const sorted = Object.entries(specialties)
        .filter(([specialty]) => specialty) // 空文字を除外
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5);

      if (sorted.length === 0) {
        container.innerHTML = '<p class="text-gray-500 text-center py-4">データがありません</p>';
        return;
      }

      const maxCount = sorted[0][1];
      const colors = ['bg-indigo-500', 'bg-blue-500', 'bg-cyan-500', 'bg-teal-500', 'bg-green-500'];

      sorted.forEach(([specialty, count], index) => {
        const percentage = (count / maxCount) * 100;

        container.innerHTML += `
          <div>
            <div class="flex justify-between mb-1">
              <span class="text-sm font-medium text-gray-700">${specialty}</span>
              <span class="text-sm text-gray-600">${count}件</span>
            </div>
            <div class="w-full bg-gray-200 rounded-full h-2">
              <div class="${colors[index]} h-2 rounded-full transition-all duration-500" style="width: ${percentage}%"></div>
            </div>
          </div>
        `;
      });
    }

    // 最近のプロジェクト一覧
    function renderRecentProjects(projects) {
      const tbody = document.getElementById('recentProjectsTable');
      tbody.innerHTML = '';

      if (projects.length === 0) {
        tbody.innerHTML = `
          <tr>
            <td colspan="8" class="px-4 py-8 text-center text-gray-500">
              案件がまだ登録されていません
            </td>
          </tr>
        `;
        return;
      }

      projects.forEach(project => {
        const date = project.createdAt 
          ? new Date(project.createdAt).toLocaleDateString('ja-JP')
          : '-';
        
        tbody.innerHTML += `
          <tr class="hover:bg-gray-50 transition">
            <td class="px-4 py-3 text-sm text-gray-900">${truncate(project.diseaseName, 30)}</td>
            <td class="px-4 py-3 text-sm text-gray-600">${project.diseaseAbbr || '-'}</td>
            <td class="px-4 py-3 text-sm">
              <span class="px-2 py-1 rounded-full text-xs font-semibold ${getTargetTypeBadgeClass(project.targetType)}">
                ${project.targetType}
              </span>
            </td>
            <td class="px-4 py-3 text-sm text-gray-600">${project.specialty || '-'}</td>
            <td class="px-4 py-3 text-sm font-medium ${project.inquiryOnly === 'TRUE' || project.inquiryOnly === true ? 'text-red-600' : 'text-green-600'}">
              ${project.inquiryOnly === 'TRUE' || project.inquiryOnly === true ? '問合せ: ' : ''}${project.recruitCount}名
            </td>
            <td class="px-4 py-3 text-sm text-gray-600">${truncate(project.client || '-', 20)}</td>
            <td class="px-4 py-3 text-sm text-gray-500">${date}</td>
            <td class="px-4 py-3 text-sm">
              <a href="https://yoshi-seed.github.io/global/project-tracker/projects.html?id=${project.id}" class="text-blue-600 hover:text-blue-800">
                <i class="fas fa-eye mr-1"></i>詳細
              </a>
            </td>
          </tr>
        `;
      });
    }

    // === ユーティリティ関数は共通utils.jsを使用 ===
    const getTargetTypeBadgeClass = ProjectUtils.getTargetTypeBadgeClass;
    const truncate = ProjectUtils.truncate;

    // ==========================================
    // Phase 3: Chart.js インタラクティブチャート
    // ==========================================
    
    // グローバル変数でチャートインスタンスを保持
    let chartInstances = {
      disease: null,
      specialty: null,
      targetType: null,
      client: null
    };
    
    // チャートデータをグローバルに保持（ドリルダウン用）
    let chartData = {
      disease: null,
      specialty: null,
      targetType: null,
      client: null
    };
    
    /**
     * チャート表示の切り替え（バーチャート ⇔ 円グラフ）
     */
    function toggleChartView(chartType) {
      const barChart = document.getElementById(`${chartType}Chart`);
      const canvasContainer = document.getElementById(`${chartType}ChartCanvas`);
      const toggleText = document.getElementById(`${chartType}ToggleText`);
      
      if (barChart.classList.contains('hidden')) {
        // 円グラフ表示中 → バーチャートに切り替え
        barChart.classList.remove('hidden');
        canvasContainer.classList.add('hidden');
        toggleText.textContent = '円グラフ表示';
      } else {
        // バーチャート表示中 → 円グラフに切り替え
        barChart.classList.add('hidden');
        canvasContainer.classList.remove('hidden');
        toggleText.textContent = 'バーチャート表示';
        
        // 円グラフを描画（データがある場合）
        if (chartData[chartType]) {
          renderPieChart(chartType, chartData[chartType]);
        }
      }
    }
    
    /**
     * Chart.js 円グラフを描画
     * 
     * @param {string} chartType - disease | specialty | targetType | client
     * @param {object} comparisonResult - generateComparisonData() の戻り値
     */
    function renderPieChart(chartType, comparisonResult) {
      const canvasId = `${chartType}Canvas`;
      const ctx = document.getElementById(canvasId);
      
      if (!ctx) {
        console.error(`Canvas element not found: ${canvasId}`);
        return;
      }
      
      // 既存のチャートを破棄
      if (chartInstances[chartType]) {
        chartInstances[chartType].destroy();
      }
      
      const { data } = comparisonResult;
      
      // Top 5 のみ表示
      const top5 = data.slice(0, 5);
      const labels = top5.map(item => item.name);
      const values = top5.map(item => item.curr);
      const prevValues = top5.map(item => item.prev);
      
      // カラーパレット
      const colorPalettes = {
        disease: [
          'rgba(239, 68, 68, 0.8)',   // red-500
          'rgba(249, 115, 22, 0.8)',  // orange-500
          'rgba(234, 179, 8, 0.8)',   // yellow-500
          'rgba(34, 197, 94, 0.8)',   // green-500
          'rgba(59, 130, 246, 0.8)'   // blue-500
        ],
        specialty: [
          'rgba(99, 102, 241, 0.8)',  // indigo-500
          'rgba(59, 130, 246, 0.8)',  // blue-500
          'rgba(6, 182, 212, 0.8)',   // cyan-500
          'rgba(20, 184, 166, 0.8)',  // teal-500
          'rgba(34, 197, 94, 0.8)'    // green-500
        ],
        targetType: [
          'rgba(59, 130, 246, 0.8)',  // blue-500
          'rgba(34, 197, 94, 0.8)',   // green-500
          'rgba(234, 179, 8, 0.8)',   // yellow-500
          'rgba(236, 72, 153, 0.8)',  // pink-500
          'rgba(99, 102, 241, 0.8)'   // indigo-500
        ],
        client: [
          'rgba(234, 179, 8, 0.8)',   // yellow-500
          'rgba(249, 115, 22, 0.8)',  // orange-500
          'rgba(239, 68, 68, 0.8)',   // red-500
          'rgba(236, 72, 153, 0.8)',  // pink-500
          'rgba(168, 85, 247, 0.8)'   // purple-500
        ]
      };
      
      const colors = colorPalettes[chartType] || colorPalettes.disease;
      
      // Chart.js 設定
      chartInstances[chartType] = new Chart(ctx, {
        type: 'pie',
        data: {
          labels: labels,
          datasets: [{
            label: '直近3ヵ月',
            data: values,
            backgroundColor: colors,
            borderColor: colors.map(c => c.replace('0.8', '1')),
            borderWidth: 2
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: true,
          plugins: {
            legend: {
              position: 'bottom',
              labels: {
                padding: 15,
                font: {
                  size: 12
                }
              }
            },
            tooltip: {
              callbacks: {
                label: function(context) {
                  const label = context.label || '';
                  const value = context.parsed;
                  const prevValue = prevValues[context.dataIndex];
                  const delta = value - prevValue;
                  const yoyPercent = prevValue > 0 ? ((delta / prevValue) * 100).toFixed(1) : '新規';
                  
                  const total = context.dataset.data.reduce((a, b) => a + b, 0);
                  const percentage = ((value / total) * 100).toFixed(1);
                  
                  return [
                    `${label}: ${value}件 (${percentage}%)`,
                    `昨年: ${prevValue}件`,
                    `変化: ${delta > 0 ? '+' : ''}${delta}件 (${yoyPercent}${typeof yoyPercent === 'number' ? '%' : ''})`
                  ];
                }
              }
            }
          },
          onClick: (event, activeElements) => {
            if (activeElements.length > 0) {
              const index = activeElements[0].index;
              const selectedLabel = labels[index];
              
              // ドリルダウン: 案件検索ページへ遷移（フィルタ適用）
              const filterParam = encodeURIComponent(selectedLabel);
              let filterField = '';
              
              if (chartType === 'disease') filterField = 'q';
              else if (chartType === 'specialty') filterField = 'specialty';
              else if (chartType === 'targetType') filterField = 'target';
              else if (chartType === 'client') filterField = 'q';
              
              window.top.location.href = `https://yoshi-seed.github.io/global/project-tracker/projects.html?${filterField}=${filterParam}`;
            }
          }
        }
      });
    }

    // ページ読み込み時に実行
    window.addEventListener('DOMContentLoaded', initDashboard);
