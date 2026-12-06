// ✅ Google Apps Script（Webアプリ）URL（config.jsから取得）
    let formReady = false;
    let formParams = {};
    // 値をセットするヘルパー関数
    function setValue(id, value) {
      const el = document.getElementById(id);
      if (!el) return;
      if (value && el instanceof HTMLSelectElement && !Array.from(el.options).some(o => o.value === String(value))) el.add(new Option(value, value));
      el.value = value ?? '';
    }

    // 実施年月をYYYY/MM形式にフォーマット
    function formatImplementationDateForInput(value) {
      if (!value) return '';
      
      // 既にYYYY/MM または YYYY/MM/DD 形式の場合
      if (/^\d{4}\/\d{1,2}(\/\d{1,2})?$/.test(value)) {
        // YYYY/MM/DD の場合は YYYY/MM に変換
        const parts = value.split('/');
        if (parts.length === 3) {
          return `${parts[0]}/${parts[1].padStart(2, '0')}`;
        }
        // YYYY/MM の場合はそのまま
        return value;
      }
      
      // ISO形式 (2024-12-01T08:00:00.000Z) や他の日付形式の場合
      const date = new Date(value);
      if (!isNaN(date.getTime())) {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        return `${year}/${month}`;
      }
      
      // パースできない場合は空文字を返す
      return '';
    }

    // 編集対象のIDとregistrationIdを保持するグローバル変数
    window.__editingId = null;
    window.__editingRegistrationId = null;

    // 編集モードの場合、既存データを読み込む
    async function loadProjectForEdit() {
      const {mode, id} = formParams;
      
      if (mode !== 'edit') { formReady = true; return; }

      // ローディング表示を表示
      const loadingOverlay = document.getElementById('loadingOverlay');
      loadingOverlay.classList.remove('hidden');

      try {
        // 画面表示を編集モードへ
        document.title = '案件編集 - プロジェクト履歴管理システム';
        const heading = document.getElementById('pageHeading');
        if (heading) {
          heading.innerHTML = '<i class="fas fa-edit mr-3 text-blue-600"></i>案件編集';
        }
        const description = document.getElementById('pageDescription');
        if (description) {
          description.textContent = '既存案件の情報を編集します。*が必須入力項目です。';
        }

        // 既存データ取得（GAS action=get）
        const data = await new Promise((resolve, reject) => google.script.run.withSuccessHandler(resolve).withFailureHandler(reject).readProjectForForm(id));
        if (!data.success || !data.project) {
          throw new Error(data.message || '対象データが見つかりません');
        }

        const p = data.project;

        // 編集対象のIDとregistrationIdを保持
        window.__editingId = p.id;
        window.__editingRegistrationId = p.registrationId;

        // フォームへ反映
        setValue('diseaseName', p.diseaseName);
        setValue('diseaseAbbr', p.diseaseAbbr);
        setValue('method', p.method);
        setValue('surveyType', p.surveyType);
        
        // 対象者種別の設定
        const targetTypeSelect = document.getElementById('targetType');
        const standardTypes = ['医師', '患者', '介護者', '医師・患者', 'KOL', '看護師', '薬剤師', 'その他'];
        if (standardTypes.includes(p.targetType)) {
          targetTypeSelect.value = p.targetType;
          if (p.targetType === 'その他') {
            // その他の場合は入力ボックスを表示
            document.getElementById('targetTypeOtherContainer').classList.remove('hidden');
            document.getElementById('targetTypeOther').required = true;
          }
        } else {
          // 標準タイプに含まれない場合は「その他」を選択して詳細入力
          targetTypeSelect.value = 'その他';
          document.getElementById('targetTypeOtherContainer').classList.remove('hidden');
          document.getElementById('targetTypeOther').required = true;
          setValue('targetTypeOther', p.targetType);
        }
        
        setValue('specialtyInput', p.specialty);
        setValue('recruitCount', p.recruitCount);
        document.getElementById('inquiryOnly').checked = (String(p.inquiryOnly) === 'TRUE' || p.inquiryOnly === true);
        setValue('targetConditions', p.targetConditions);
        setValue('drug', p.drug);
        setValue('recruitCompany', p.recruitCompany);
        setValue('moderator', p.moderator);
        setValue('client', p.client);
        setValue('endClient', p.endClient);
        setValue('projectNumber', p.projectNumber);
        // 実施年月はYYYY/MM形式にフォーマット
        setValue('implementationDate', formatImplementationDateForInput(p.implementationDate));

        // ★登録担当は空欄にして、編集者名を入れさせる
        setValue('registrant', '');
        const registrantLabel = document.querySelector('label[for="registrant"]');
        if (registrantLabel) {
          registrantLabel.innerHTML = '<i class="fas fa-user-check mr-2 text-teal-600"></i>編集者名 <span class="text-red-500">*</span>';
        }
        const registrantInput = document.getElementById('registrant');
        if (registrantInput) {
          registrantInput.placeholder = '例: 本田';
        }

        // 送信ボタンのテキストを変更
        const submitButton = document.querySelector('button[type="submit"]');
        if (submitButton) {
          submitButton.innerHTML = '<i class="fas fa-save"></i><span>この内容で更新する</span>';
        }

        // 成功メッセージのエリアを非表示
        document.getElementById('successMessage').classList.add('hidden');
        
        formReady = true;

      } catch (error) {
        console.error('❌ データ読み込みエラー:', error);
        
        // エラーメッセージを表示
        let errorMessage = 'データの読み込みに失敗しました。';
        
        if (error.name === 'AbortError' || error.name === 'TimeoutError') {
          errorMessage = 'データ取得がタイムアウトしました。ネットワーク接続を確認して再度お試しください。';
        } else if (error.message) {
          errorMessage += '\n\n詳細: ' + error.message;
        }
        
        
        
        // 案件一覧へ戻る
        showErrorMessage(errorMessage);
      } finally {
        // ローディング表示を非表示
        loadingOverlay.classList.add('hidden');
      }
    }

    // ページ読み込み時に編集モードをチェック
    window.addEventListener('DOMContentLoaded', () => google.script.url.getLocation(location => { formParams = location.parameter; loadProjectForEdit(); }));

    // フォーム送信
    document.getElementById('projectForm').addEventListener('submit', async function(e) {
      e.preventDefault();
      
      // クライアント/エンドクライアントのカスタムバリデーション
      const client = document.getElementById('client').value.trim();
      const endClient = document.getElementById('endClient').value.trim();
      const clientInput = document.getElementById('client');
      const endClientInput = document.getElementById('endClient');
      
      // どちらも空の場合はエラー
      if (!client && !endClient) {
        clientInput.setCustomValidity('クライアントまたはエンドクライアントのいずれかを入力してください');
        endClientInput.setCustomValidity('クライアントまたはエンドクライアントのいずれかを入力してください');
        
        // ブラウザのネイティブバリデーションメッセージを表示
        clientInput.reportValidity();
        return;
      } else {
        // エラーをクリア
        clientInput.setCustomValidity('');
        endClientInput.setCustomValidity('');
      }

      // 対象者種別が「医師」の場合、専門が必須
      const targetTypeSelect = document.getElementById('targetType').value;
      const targetTypeOther = document.getElementById('targetTypeOther').value.trim();
      const finalTargetType = targetTypeSelect === 'その他' ? targetTypeOther : targetTypeSelect;
      const specialtyInput = document.getElementById('specialtyInput');
      const specialtyValue = specialtyInput.value.trim();
      const specialtyCode = document.getElementById('specialtyCode').value;
      
      // 編集モードの判定
      if (!formReady) { showErrorMessage('案件を読み込み中、または読み込みに失敗しました。'); return; }
      const isEditMode = formParams.mode === 'edit';
      console.log('🔍 バリデーションチェック - 編集モード:', isEditMode, 'editingId:', window.__editingId);
      
      // 編集モードでは専門のバリデーションをスキップ（登録時にチェック済み）
      if (!isEditMode) {
        console.log('✅ 新規登録モード: 専門のバリデーションを実行');
        // 専門フィールドのバリデーション（新規登録時のみ）
        // 1. 対象者種別が「医師」の場合の必須チェック
        if (finalTargetType === '医師') {
          if (!specialtyValue) {
            // 専門が未入力の場合
            specialtyInput.setCustomValidity('対象者種別が「医師」の場合、専門（診療科）の選択が必須です');
            specialtyInput.reportValidity();
            showErrorMessage('対象者種別が「医師」の場合、専門（診療科）を選択してください');
            
            // 専門フィールドを赤枠で強調
            specialtyInput.classList.add('border-red-500');
            specialtyInput.focus();
            return;
          }
        }
        
        // 2. 専門に入力がある場合は、必ず候補から選択されたものかをチェック（対象者種別に関係なく）
        if (specialtyValue) {
          if (!specialtyCode) {
            // 専門が入力されているがマスタから選択されていない場合（手入力のまま、または複数コピペ）
            specialtyInput.setCustomValidity('表示された候補の中から専門（診療科）を選択してください');
            specialtyInput.reportValidity();
            showErrorMessage('専門（診療科）は候補の中から1つ選択してください。複数の専門を入力することはできません。');
            
            // 専門フィールドを赤枠で強調
            specialtyInput.classList.add('border-red-500');
            specialtyInput.focus();
            return;
          }
        }
      } else {
        console.log('⏭️ 編集モード: 専門のバリデーションをスキップ');
      }
      
      // バリデーションクリア
      specialtyInput.setCustomValidity('');
      specialtyInput.classList.remove('border-red-500');

      // 送信ボタンを無効化
      const submitButton = e.target.querySelector('button[type="submit"]');
      const originalText = submitButton.innerHTML;
      submitButton.disabled = true;
      submitButton.innerHTML = '<i class="fas fa-spinner fa-spin"></i><span>送信中...</span>';

      // フォームデータを収集
      const formData = {
        diseaseName: document.getElementById('diseaseName').value.trim(),
        diseaseAbbr: document.getElementById('diseaseAbbr').value.trim(),
        method: document.getElementById('method').value.trim(),
        surveyType: document.getElementById('surveyType').value.trim(),
        targetType: finalTargetType,
        specialty: specialtyValue,
        recruitCount: parseInt(document.getElementById('recruitCount').value) || 0,
        inquiryOnly: document.getElementById('inquiryOnly').checked,
        targetConditions: document.getElementById('targetConditions').value.trim(),
        drug: document.getElementById('drug').value.trim(),
        recruitCompany: document.getElementById('recruitCompany').value.trim(),
        moderator: document.getElementById('moderator').value.trim(),
        client: client,
        endClient: endClient,
        projectNumber: document.getElementById('projectNumber').value.trim(),
        implementationDate: document.getElementById('implementationDate').value.trim(),
        registrant: document.getElementById('registrant').value.trim()
      };

      // 編集モード判定（上で既に実行済み）
      const action = isEditMode ? 'update' : 'add';

      console.log('📝 送信モード:', isEditMode ? '編集' : '新規登録');
      console.log('📋 編集ID:', window.__editingId);

      try {
        // ✅ GAS(Webアプリ) にPOST
        const payload = {
          ...formData,
          action: action,
          clientTimestamp: new Date().toISOString(),
        };

        // 編集モードの場合はidとeditorNameを追加
        if (isEditMode) {
          payload.id = window.__editingId;
          payload.expectedRegistrationId = window.__editingRegistrationId;
          payload.editorName = formData.registrant;
          payload.reason = ''; // 編集理由は任意（必要なら入力フィールドを追加）
          console.log('✏️ 編集モード: ID=' + payload.id + ', editorName=' + payload.editorName);
        }

        const result = await new Promise((resolve, reject) => google.script.run.withSuccessHandler(resolve).withFailureHandler(reject).submitProjectChange(payload));
        if (result && result.success) {
          // 成功: 登録/更新情報を表示
          showSuccessMessage(result);
          
          // ブラウザアラートで成功を通知
          if (isEditMode) {
            document.getElementById('successTitle').textContent = '更新しました。';
            // 編集モードの場合は詳細ページへ戻る
            document.getElementById('projectLink').focus();
          } else {
            document.getElementById('successTitle').textContent = '登録しました。';
            // フォームをリセット
            setTimeout(() => {
              resetForm();
            }, 800);
          }
        } else {
          // エラー: バリデーションエラーを表示
          if (result && result.details) {
            showValidationErrors(result.details);
          } else {
            showErrorMessage((result && (result.message || result.error)) || 'エラーが発生しました');
          }
        }
      } catch (error) {
        console.error('API Error:', error);
        showErrorMessage('通信エラーが発生しました: ' + error.message);
      } finally {
        // 送信ボタンを再度有効化
        submitButton.disabled = false;
        submitButton.innerHTML = originalText;
      }
    });

    // フォームをリセット
    function resetForm() {
      document.getElementById('projectForm').reset();
      // バリデーションエラー表示をクリア
      document.querySelectorAll('.error-text').forEach(el => el.remove());
      document.querySelectorAll('.border-red-500').forEach(el => {
        el.classList.remove('border-red-500');
        el.classList.add('border-gray-300');
      });
      // 対象者種別「その他」の入力ボックスを非表示に
      document.getElementById('targetTypeOtherContainer').classList.add('hidden');
      document.getElementById('targetTypeOther').required = false;
    }

    // 成功メッセージ表示
    function showSuccessMessage(result) {
      const element = document.getElementById('successMessage');

      const idEl = document.getElementById('savedId');
      const regEl = document.getElementById('savedRegistrationId');
      const projectLink = document.getElementById('projectLink');

      if (idEl) idEl.textContent = result.id != null ? String(result.id) : '-';
      if (regEl) regEl.textContent = result.registrationId ? String(result.registrationId) : '-';

      if (projectLink) {
        projectLink.href = result.id != null ? `https://script.google.com/a/macros/seedplanning.co.jp/s/AKfycbyl204tsGfIAMiI01W7vALljvu4xAq0NDUIfX_f1-sHJUMvn5j6tM5eOFr6ONTMuXGs/exec?action=search&id=${encodeURIComponent(result.id)}` : "https://script.google.com/a/macros/seedplanning.co.jp/s/AKfycbyl204tsGfIAMiI01W7vALljvu4xAq0NDUIfX_f1-sHJUMvn5j6tM5eOFr6ONTMuXGs/exec?action=search";
      }

      element.classList.remove('hidden');
      // 自動的に非表示にしない（ユーザーが確認するまで表示）
    }

    function hideSuccessMessage() {
      document.getElementById('successMessage').classList.add('hidden');
    }

    // バリデーションエラー表示
    function showValidationErrors(errors) {
      // 既存のエラー表示をクリア
      document.querySelectorAll('.error-text').forEach(el => el.remove());
      document.querySelectorAll('.border-red-500').forEach(el => {
        el.classList.remove('border-red-500');
        el.classList.add('border-gray-300');
      });

      // 各フィールドにエラーを表示
      Object.entries(errors).forEach(([field, message]) => {
        const input = document.getElementById(field);
        if (input) {
          // 入力欄を赤枠に
          input.classList.remove('border-gray-300');
          input.classList.add('border-red-500');
          
          // エラーメッセージを追加
          const errorDiv = document.createElement('p');
          errorDiv.className = 'error-text text-xs text-red-500 mt-1';
          errorDiv.textContent = message;
          input.parentElement.appendChild(errorDiv);
        }
      });

      // 一般的なエラーメッセージも表示
      showErrorMessage('入力内容に誤りがあります。赤字の項目を確認してください。');
    }

    // エラーメッセージ表示
    function showErrorMessage(message) {
      const element = document.getElementById('errorMessage');
      document.getElementById('errorText').textContent = message;
      element.classList.remove('hidden');
      
      setTimeout(hideErrorMessage, 5000);
    }

    function hideErrorMessage() {
      document.getElementById('errorMessage').classList.add('hidden');
    }

    // データベースJSの読み込みを削除（もうLocalStorageを使わない）
    
    // クライアント/エンドクライアントのリアルタイムバリデーション
    (function setupClientValidation() {
      const clientInput = document.getElementById('client');
      const endClientInput = document.getElementById('endClient');
      
      function clearClientValidation() {
        const client = clientInput.value.trim();
        const endClient = endClientInput.value.trim();
        
        // どちらかに入力があればエラーをクリア
        if (client || endClient) {
          clientInput.setCustomValidity('');
          endClientInput.setCustomValidity('');
        }
      }
      
      // 入力時にバリデーションをクリア
      clientInput.addEventListener('input', clearClientValidation);
      endClientInput.addEventListener('input', clearClientValidation);
    })();

    // 対象者種別「その他」の表示/非表示とバリデーション
    (function setupTargetTypeOther() {
      const targetTypeSelect = document.getElementById('targetType');
      const otherContainer = document.getElementById('targetTypeOtherContainer');
      const otherInput = document.getElementById('targetTypeOther');
      const specialtyRequired = document.getElementById('specialtyRequired');
      const specialtyInput = document.getElementById('specialtyInput');
      
      // 選択変更時の処理
      targetTypeSelect.addEventListener('change', function() {
        if (this.value === 'その他') {
          // その他を選択時：入力ボックスを表示し、必須化
          otherContainer.classList.remove('hidden');
          otherInput.required = true;
        } else {
          // その他以外を選択時：入力ボックスを非表示にし、必須を解除
          otherContainer.classList.add('hidden');
          otherInput.required = false;
          otherInput.value = ''; // 入力内容をクリア
        }
        
        // 対象者種別が「医師」の場合、専門に必須マークを表示
        const finalTargetType = (this.value === 'その他') ? otherInput.value.trim() : this.value;
        if (finalTargetType === '医師') {
          specialtyRequired.style.display = 'inline';
          specialtyInput.setAttribute('aria-required', 'true');
        } else {
          specialtyRequired.style.display = 'none';
          specialtyInput.removeAttribute('aria-required');
        }
      });
      
      // 「その他」入力時にも医師かどうかをチェック
      otherInput.addEventListener('input', function() {
        if (targetTypeSelect.value === 'その他') {
          if (this.value.trim() === '医師') {
            specialtyRequired.style.display = 'inline';
            specialtyInput.setAttribute('aria-required', 'true');
          } else {
            specialtyRequired.style.display = 'none';
            specialtyInput.removeAttribute('aria-required');
          }
        }
      });
    })();

    // 専門フィールドのバリデーションクリア
    (function setupSpecialtyValidation() {
      const specialtyInput = document.getElementById('specialtyInput');
      const targetTypeSelect = document.getElementById('targetType');
      
      // 専門入力時にエラー状態をクリア
      specialtyInput.addEventListener('input', function() {
        this.setCustomValidity('');
        this.classList.remove('border-red-500');
        hideErrorMessage();
      });
      
      // 対象者種別変更時にも専門のエラー状態をクリア
      targetTypeSelect.addEventListener('change', function() {
        specialtyInput.setCustomValidity('');
        specialtyInput.classList.remove('border-red-500');
      });
    })();

    // 実績数（リクルート人数）は半角数字のみ受け付ける
    (function setupRecruitCountValidation() {
      const recruitCountInput = document.getElementById('recruitCount');
      
      // 入力時に半角数字以外を除去
      recruitCountInput.addEventListener('input', function(e) {
        // 現在の値から半角数字以外を削除
        this.value = this.value.replace(/[^0-9]/g, '');
      });
      
      // キー入力時に半角数字、制御キー以外をブロック
      recruitCountInput.addEventListener('keydown', function(e) {
        // 許可するキー: 数字、バックスペース、デリート、タブ、エスケープ、エンター、矢印キー
        const allowedKeys = ['Backspace', 'Delete', 'Tab', 'Escape', 'Enter', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
        const isNumber = (e.key >= '0' && e.key <= '9');
        const isAllowedKey = allowedKeys.includes(e.key);
        const isCtrlA = (e.key === 'a' && (e.ctrlKey || e.metaKey)); // Ctrl+A (全選択)
        const isCtrlC = (e.key === 'c' && (e.ctrlKey || e.metaKey)); // Ctrl+C (コピー)
        const isCtrlV = (e.key === 'v' && (e.ctrlKey || e.metaKey)); // Ctrl+V (ペースト)
        const isCtrlX = (e.key === 'x' && (e.ctrlKey || e.metaKey)); // Ctrl+X (カット)
        
        if (!isNumber && !isAllowedKey && !isCtrlA && !isCtrlC && !isCtrlV && !isCtrlX) {
          e.preventDefault();
        }
      });
      
      // ペースト時に半角数字以外を除去
      recruitCountInput.addEventListener('paste', function(e) {
        e.preventDefault();
        const pastedText = (e.clipboardData || window.clipboardData).getData('text');
        const numericOnly = pastedText.replace(/[^0-9]/g, '');
        
        // カーソル位置に数字のみを挿入
        const start = this.selectionStart;
        const end = this.selectionEnd;
        const currentValue = this.value;
        this.value = currentValue.slice(0, start) + numericOnly + currentValue.slice(end);
        
        // カーソル位置を更新
        const newPosition = start + numericOnly.length;
        this.setSelectionRange(newPosition, newPosition);
      });
    })();
