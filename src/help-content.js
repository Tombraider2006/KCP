// Тексты справок: разметка здесь, строки — в файлах languages/*.txt
/* global t */

function getTelegramHelpContent() {
  return `<div class="help-text">
            <h3 style="color: #00d4ff; margin-bottom: 20px;">${t('help_telegram_01')}</h3>
            
            <div style="margin-bottom: 25px;">
                <h4 style="color: #7ea8c8; margin-bottom: 10px;">${t('help_telegram_02')}</h4>
                <div style="background: rgba(0, 212, 255, 0.1); padding: 15px; border-radius: 8px; margin: 10px 0;">
                    <p>${t('help_telegram_03')}</p>
                    <p>${t('help_telegram_04')}</p>
                    <p>${t('help_telegram_05')}</p>
                    <p>${t('help_telegram_06')}</p>
                    <div style="background: rgba(0, 212, 255, 0.2); padding: 10px; border-radius: 6px; margin-top: 10px;">
                        ${t('help_telegram_07')}
                    </div>
                </div>
            </div>

            <div style="margin-bottom: 25px;">
                <h4 style="color: #7ea8c8; margin-bottom: 10px;">${t('help_telegram_08')}</h4>
                <div style="background: rgba(0, 212, 255, 0.1); padding: 15px; border-radius: 8px; margin: 10px 0;">
                    <p>${t('help_telegram_09')}</p>
                    <p>${t('help_telegram_10')}</p>
                    <p>${t('help_telegram_11')}</p>
                    <p>${t('help_telegram_12')}</p>
                    
                    <p style="margin-top: 15px;">${t('help_telegram_13')}</p>
                    <p>${t('help_telegram_14')}</p>
                    <p>${t('help_telegram_15')}</p>
                    <p>${t('help_telegram_16')}</p>
                    <p>${t('help_telegram_17')}</p>
                    ${t('help_telegram_18')}
                    <p>${t('help_telegram_19')}</p>
                    
                    <div style="background: rgba(0, 212, 255, 0.2); padding: 10px; border-radius: 6px; margin-top: 10px;">
                        ${t('help_telegram_20')}
                    </div>
                </div>
            </div>

            <div style="margin-bottom: 25px;">
                <h4 style="color: #7ea8c8; margin-bottom: 10px;">${t('help_telegram_21')}</h4>
                <div style="background: rgba(0, 212, 255, 0.1); padding: 15px; border-radius: 8px; margin: 10px 0;">
                    <p>${t('help_telegram_22')}</p>
                    <p>${t('help_telegram_23')}</p>
                    <p>${t('help_telegram_24')}</p>
                    <p>${t('help_telegram_25')}</p>
                    <p>${t('help_telegram_26')}</p>
                    <p>${t('help_telegram_27')}</p>
                    <div style="background: rgba(255, 193, 7, 0.2); padding: 10px; border-radius: 6px; margin-top: 10px;">
                        ${t('help_telegram_28')}
                    </div>
                </div>
            </div>

            <div style="margin-bottom: 25px;">
                <h4 style="color: #7ea8c8; margin-bottom: 10px;">${t('help_telegram_29')}</h4>
                <div style="background: rgba(0, 212, 255, 0.1); padding: 15px; border-radius: 8px; margin: 10px 0;">
                    <p>${t('help_telegram_30')}</p>
                    <p>${t('help_telegram_31')}</p>
                    <p>${t('help_telegram_32')}</p>
                    <p>${t('help_telegram_33')}</p>
                    <p>${t('help_telegram_34')}</p>
                </div>
            </div>

            <div style="background: rgba(255, 193, 7, 0.2); padding: 15px; border-radius: 8px; margin: 15px 0;">
                <h4 style="color: #ffc107; margin-bottom: 10px;">${t('help_telegram_35')}</h4>
                <ul style="margin: 10px 0; padding-left: 20px;">
                    <li>${t('help_telegram_36')}</li>
                    <li>${t('help_telegram_37')}</li>
                    <li>${t('help_telegram_38')}</li>
                    <li>${t('help_telegram_39')}</li>
                </ul>
            </div>
        </div>`;
}

function getBambuLabHelpContent() {
  return `<div class="help-text">
            <h3 style="color: #00d4ff; margin-bottom: 20px;">${t('help_bambu_01')}</h3>
            
            <div style="margin-bottom: 25px;">
                <h4 style="color: #7ea8c8; margin-bottom: 10px;">${t('help_bambu_02')}</h4>
                <div style="background: rgba(0, 212, 255, 0.1); padding: 15px; border-radius: 8px; margin: 10px 0;">
                    <p>${t('help_bambu_03')}</p>
                    <p>${t('help_bambu_04')}</p>
                    <p>${t('help_bambu_05')}</p>
                    <p>${t('help_bambu_06')}</p>
                </div>
            </div>

            <div style="margin-bottom: 25px;">
                <h4 style="color: #7ea8c8; margin-bottom: 10px;">${t('help_bambu_07')}</h4>
                <div style="background: rgba(0, 212, 255, 0.1); padding: 15px; border-radius: 8px; margin: 10px 0;">
                    <p>${t('help_bambu_08')}</p>
                    <p>${t('help_bambu_09')}</p>
                    <p>${t('help_bambu_10')}</p>
                    <p>${t('help_bambu_11')}</p>
                    <p>${t('help_bambu_12')}</p>
                </div>
            </div>

            <div style="margin-bottom: 25px;">
                <h4 style="color: #7ea8c8; margin-bottom: 10px;">${t('help_bambu_13')}</h4>
                <div style="background: rgba(0, 212, 255, 0.1); padding: 15px; border-radius: 8px; margin: 10px 0;">
                    <p>${t('help_bambu_14')}</p>
                    <p>${t('help_bambu_15')}</p>
                    <p>${t('help_bambu_16')}</p>
                    <div style="background: rgba(0, 212, 255, 0.2); padding: 10px; border-radius: 6px; margin-top: 10px;">
                        ${t('help_bambu_17')}
                    </div>
                </div>
            </div>

            <div style="margin-bottom: 25px;">
                <h4 style="color: #7ea8c8; margin-bottom: 10px;">${t('help_bambu_18')}</h4>
                <div style="background: rgba(0, 212, 255, 0.1); padding: 15px; border-radius: 8px; margin: 10px 0;">
                    <p>${t('help_bambu_19')}</p>
                    <p>${t('help_bambu_20')}</p>
                    <p>${t('help_bambu_21')}</p>
                    <p>${t('help_bambu_22')}</p>
                    <p>${t('help_bambu_23')}</p>
                    <p>${t('help_bambu_24')}</p>
                    <p>${t('help_bambu_25')}</p>
                </div>
            </div>

            <div style="background: rgba(255, 193, 7, 0.2); padding: 15px; border-radius: 8px; margin: 15px 0;">
                <h4 style="color: #ffc107; margin-bottom: 10px;">${t('help_bambu_26')}</h4>
                <ul style="margin: 10px 0; padding-left: 20px;">
                    <li>${t('help_bambu_27')}</li>
                    <li>${t('help_bambu_28')}</li>
                    <li>${t('help_bambu_29')}</li>
                    <li>${t('help_bambu_30')}</li>
                    <li>${t('help_bambu_31')}</li>
                    <li>${t('help_bambu_32')}</li>
                </ul>
            </div>

            <div style="background: rgba(40, 167, 69, 0.2); padding: 15px; border-radius: 8px; margin: 15px 0;">
                <h4 style="color: #28a745; margin-bottom: 10px;">${t('help_bambu_33')}</h4>
                <p>${t('help_bambu_34')}</p>
                <ul style="margin: 10px 0; padding-left: 20px;">
                    <li>${t('help_bambu_35')}</li>
                    <li>${t('help_bambu_36')}</li>
                    <li>${t('help_bambu_37')}</li>
                    <li>${t('help_bambu_38')}</li>
                    <li>${t('help_bambu_39')}</li>
                </ul>
            </div>
        </div>`;
}

function getPrinterManagementHelpContent() {
  return `<div class="help-text">
        <div style="text-align: left;">
            <h4 style="color: #00d4ff; margin-bottom: 15px;">${t('help_printers_01')}</h4>
            
            <div style="margin-bottom: 20px;">
                <h5 style="color: #00d4ff; margin-bottom: 10px;">${t('help_printers_02')}</h5>
                <p style="color: #ccc; font-size: 14px; line-height: 1.6; margin-bottom: 10px;">
                    ${t('help_printers_03')}
                </p>
                <ul style="color: #888; font-size: 13px; line-height: 1.6;">
                    <li>${t('help_printers_04')}</li>
                    <li>${t('help_printers_05')}</li>
                    <li>${t('help_printers_06')}</li>
                    <li>${t('help_printers_07')}</li>
                </ul>
            </div>
            
            <div style="margin-bottom: 20px;">
                <h5 style="color: #00d4ff; margin-bottom: 10px;">${t('help_printers_08')}</h5>
                <p style="color: #ccc; font-size: 14px; line-height: 1.6; margin-bottom: 10px;">
                    ${t('help_printers_09')}
                </p>
                <ul style="color: #888; font-size: 13px; line-height: 1.6;">
                    <li>${t('help_printers_10')}</li>
                    <li>${t('help_printers_11')}</li>
                    <li>${t('help_printers_12')}</li>
                    <li>${t('help_printers_13')}</li>
                </ul>
                <p style="color: #fd7e14; font-size: 13px; margin-top: 10px;">
                    ${t('help_printers_14')}
                </p>
            </div>
            
            <div style="margin-bottom: 20px;">
                <h5 style="color: #00d4ff; margin-bottom: 10px;">${t('help_printers_15')}</h5>
                <p style="color: #ccc; font-size: 14px; line-height: 1.6; margin-bottom: 10px;">
                    ${t('help_printers_16')}
                </p>
                <ul style="color: #888; font-size: 13px; line-height: 1.6;">
                    <li>${t('help_printers_17')}</li>
                    <li>${t('help_printers_18')}</li>
                    <li>${t('help_printers_19')}</li>
                    <li>${t('help_printers_20')}</li>
                </ul>
            </div>
            
            <div style="margin-bottom: 20px;">
                <h5 style="color: #00d4ff; margin-bottom: 10px;">${t('help_printers_21')}</h5>
                <p style="color: #ccc; font-size: 14px; line-height: 1.6; margin-bottom: 10px;">
                    ${t('help_printers_22')}
                </p>
                <ul style="color: #888; font-size: 13px; line-height: 1.6;">
                    <li>${t('help_printers_23')}</li>
                    <li>${t('help_printers_24')}</li>
                    <li>${t('help_printers_25')}</li>
                    <li>${t('help_printers_26')}</li>
                </ul>
            </div>
            
            <div style="margin-bottom: 15px;">
                <h5 style="color: #00d4ff; margin-bottom: 10px;">${t('help_printers_27')}</h5>
                <ul style="color: #ccc; font-size: 14px; line-height: 1.8;">
                    <li>${t('help_printers_28')}</li>
                    <li>${t('help_printers_29')}</li>
                    <li>${t('help_printers_30')}</li>
                    <li>${t('help_printers_31')}</li>
                    <li>${t('help_printers_32')}</li>
                </ul>
            </div>
            
            <div style="margin-top: 20px; padding-top: 15px; border-top: 1px solid #333;">
                <button class="btn btn-primary" onclick="window.electronAPI.send('show-bambu-help'); closePrinterManagementHelp();" style="width: 100%; margin-bottom: 10px;">
                    ${t('help_printers_33')}
                </button>
            </div>
        </div>
    </div>`;
}

function getAnalyticsHelpContent() {
  return `<div class="help-text">
            <div class="help-section">
                <h4>${t('help_analytics_01')}</h4>
                <p>${t('help_analytics_02')}</p>
            </div>
            
            <div class="help-section">
                <h4>${t('help_analytics_03')}</h4>
                <ul>
                    <li>${t('help_analytics_04')}</li>
                    <li>${t('help_analytics_05')}</li>
                    <li>${t('help_analytics_06')}</li>
                    <li>${t('help_analytics_07')}</li>
                </ul>
            </div>
            
            <div class="help-section">
                <h4>${t('help_analytics_08')}</h4>
                <p>${t('help_analytics_09')}</p>
                <ul>
                    <li>${t('help_analytics_10')}</li>
                    <li>${t('help_analytics_11')}</li>
                    <li>${t('help_analytics_12')}</li>
                </ul>
                <p>${t('help_analytics_13')}</p>
            </div>
            
            <div class="help-section">
                <h4>${t('help_analytics_14')}</h4>
                <p>${t('help_analytics_15')}</p>
                <ul>
                    <li>${t('help_analytics_16')}</li>
                    <li>${t('help_analytics_17')}</li>
                </ul>
                <p>${t('help_analytics_18')}</p>
            </div>
            
            <div class="help-section">
                <h4>${t('help_analytics_19')}</h4>
                <p>${t('help_analytics_20')}</p>
                <ul>
                    <li>${t('help_analytics_21')}</li>
                    <li>${t('help_analytics_22')}</li>
                    <li>${t('help_analytics_23')}</li>
                </ul>
            </div>
            
            <div class="help-section">
                <h4>${t('help_analytics_24')}</h4>
                <ul>
                    <li>${t('help_analytics_25')}</li>
                    <li>${t('help_analytics_26')}</li>
                </ul>
            </div>
            
            <div class="help-section">
                <h4>${t('help_analytics_27')}</h4>
                <p>${t('help_analytics_28')}</p>
            </div>
            
            <div class="help-section" style="background: #2a2a2a; padding: 15px; border-radius: 8px; border-left: 4px solid #00d4ff;">
                <h4>${t('help_analytics_29')}</h4>
                <p>${t('help_analytics_30')}</p>
                
                <h5 style="color: #00d4ff; margin-top: 15px;">${t('help_analytics_31')}</h5>
                <ul>
                    <li>${t('help_analytics_32')}</li>
                    <li>${t('help_analytics_33')}</li>
                    <li>${t('help_analytics_34')}</li>
                </ul>
                
                <h5 style="color: #00d4ff; margin-top: 15px;">${t('help_analytics_35')}</h5>
                <ul>
                    <li>${t('help_analytics_36')}</li>
                    <li>${t('help_analytics_37')}</li>
                    <li>${t('help_analytics_38')}</li>
                    <li>${t('help_analytics_39')}</li>
                </ul>
                
                <h5 style="color: #00d4ff; margin-top: 15px;">${t('help_analytics_40')}</h5>
                <p>${t('help_analytics_41')}</p>
                <ul>
                    <li>${t('help_analytics_42')}</li>
                    <li>${t('help_analytics_43')}</li>
                    <li>${t('help_analytics_44')}</li>
                    <li>${t('help_analytics_45')}</li>
                    <li>${t('help_analytics_46')}</li>
                    <li>${t('help_analytics_47')}</li>
                </ul>
                <p>${t('help_analytics_48')}</p>
                
                <h5 style="color: #00d4ff; margin-top: 15px;">${t('help_analytics_49')}</h5>
                <ul>
                    <li>${t('help_analytics_50')}</li>
                    <li>${t('help_analytics_51')}</li>
                    <li>${t('help_analytics_52')}</li>
                    <li>${t('help_analytics_53')}</li>
                </ul>
                
                <h5 style="color: #00d4ff; margin-top: 15px;">${t('help_analytics_54')}</h5>
                <p>${t('help_analytics_55')}</p>
                <ul>
                    <li>${t('help_analytics_56')}</li>
                    <li>${t('help_analytics_57')}</li>
                </ul>
                <p style="margin-top: 10px; color: #888;">${t('help_analytics_58')}</p>
            </div>
        </div>`;
}

// Встроенные руководства: раздел (ключ заголовка) и число пунктов в нём; пункты — ключ_1, ключ_2…
const GUIDES = {
  webserver: [
    ['help_webserver_1', 2],
    ['help_webserver_2', 4],
    ['help_webserver_3', 3],
    ['help_webserver_4', 1],
  ],
  tuya: [
    ['help_tuya_1', 2],
    ['help_tuya_2', 5],
    ['help_tuya_3', 2],
    ['help_plugs_link', 2],
    ['help_tuya_4', 2],
  ],
  homeassistant: [
    ['help_homeassistant_1', 2],
    ['help_homeassistant_2', 2],
    ['help_homeassistant_3', 2],
    ['help_plugs_link', 2],
    ['help_homeassistant_4', 2],
  ],
};

function getGuideContent(name) {
  return GUIDES[name]
    .map(([key, count]) => {
      const items = Array.from({ length: count }, (_, i) => `<li>${t(`${key}_${i + 1}`)}</li>`);
      return `<div class="help-section"><h4>${t(key)}</h4><ol>${items.join('')}</ol></div>`;
    })
    .join('');
}
