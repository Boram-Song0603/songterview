/**
 * Android 정적 App Shortcut("녹음 바로 시작")을 재실행 가능하게(idempotent) 등록하는 config
 * plugin. `npx expo prebuild`/EAS Build가 매번 android/ 폴더를 새로 생성하므로, 여기서 만드는
 * 리소스와 manifest 변경은 다시 실행해도 항상 같은 결과가 나와야 한다 — 프로젝트 절대 경로를
 * 하드코딩하지 않고(`config.modRequest.projectRoot` 사용), 순수 JS(CommonJS)로 작성해 별도
 * TypeScript 빌드 단계 없이 Node가 바로 require할 수 있게 한다(이 프로젝트는 app.json만 쓰고
 * app.config.ts가 없다).
 *
 * 생성/연결하는 것:
 * - res/values/strings.xml에 shortcut 짧은 라벨 문자열(`quick_record_shortcut_short_label`)
 * - res/xml/shortcuts.xml (shortcut 정의, 아이콘은 새로 만들지 않고 기존 `@mipmap/ic_launcher`
 *   재사용 — 앱 어댑티브 아이콘으로부터 Expo prebuild가 이미 표준 방식으로 생성해주는 런처
 *   아이콘이다)
 * - MAIN/LAUNCHER Activity에 `<meta-data android:name="android.app.shortcuts"
 *   android:resource="@xml/shortcuts" />`
 *
 * shortcuts.xml의 `<intent>`는 `android:targetPackage`/`android:targetClass`를 지정하지 않는다
 * — `songterview://` scheme에 대한 VIEW/BROWSABLE intent-filter는 Expo의 `scheme` 설정이 이미
 * MAIN Activity에 등록해주므로, 시스템이 그 필터로 이 앱을 알아서 찾는다(액티비티 클래스 이름을
 * 하드코딩할 필요가 없다 — 더 안전하고 향후 변경에도 안 깨진다).
 */
const { AndroidConfig, withAndroidManifest, withDangerousMod, withStringsXml, createRunOncePlugin } = require("@expo/config-plugins");
const fs = require("fs");
const path = require("path");

const SHORTCUT_ID = "quick_record";
const SHORTCUT_STRING_NAME = "quick_record_shortcut_short_label";
const SHORTCUT_STRING_VALUE = "녹음 바로 시작";
const SHORTCUTS_METADATA_NAME = "android.app.shortcuts";
const SHORTCUTS_METADATA_RESOURCE = "@xml/shortcuts";
const QUICK_RECORD_URI = "songterview://record?autostart=true";

const SHORTCUTS_XML = `<?xml version="1.0" encoding="utf-8"?>
<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">
    <shortcut
        android:shortcutId="${SHORTCUT_ID}"
        android:enabled="true"
        android:icon="@mipmap/ic_launcher"
        android:shortcutShortLabel="@string/${SHORTCUT_STRING_NAME}">
        <intent
            android:action="android.intent.action.VIEW"
            android:data="${QUICK_RECORD_URI}" />
    </shortcut>
</shortcuts>
`;

/** @type {import("@expo/config-plugins").ConfigPlugin} */
function withQuickRecordShortcutStrings(config) {
  return withStringsXml(config, (config) => {
    const item = AndroidConfig.Resources.buildResourceItem({
      name: SHORTCUT_STRING_NAME,
      value: SHORTCUT_STRING_VALUE,
      translatable: false,
    });
    // setStringItem은 같은 name의 기존 항목을 새 값으로 대체한다(중복 추가 아님) — 재실행 시에도
    // 안전하다.
    config.modResults = AndroidConfig.Strings.setStringItem([item], config.modResults);
    return config;
  });
}

/** @type {import("@expo/config-plugins").ConfigPlugin} */
function withQuickRecordShortcutManifest(config) {
  return withAndroidManifest(config, (config) => {
    const mainActivity = AndroidConfig.Manifest.getMainActivityOrThrow(config.modResults);
    if (!mainActivity["meta-data"]) {
      mainActivity["meta-data"] = [];
    }
    const existing = mainActivity["meta-data"].find(
      (item) => item.$ && item.$["android:name"] === SHORTCUTS_METADATA_NAME
    );
    if (existing) {
      existing.$["android:resource"] = SHORTCUTS_METADATA_RESOURCE;
    } else {
      mainActivity["meta-data"].push({
        $: {
          "android:name": SHORTCUTS_METADATA_NAME,
          "android:resource": SHORTCUTS_METADATA_RESOURCE,
        },
      });
    }
    return config;
  });
}

/** @type {import("@expo/config-plugins").ConfigPlugin} */
function withQuickRecordShortcutXml(config) {
  return withDangerousMod(config, [
    "android",
    async (config) => {
      const resFolder = await AndroidConfig.Paths.getResourceFolderAsync(config.modRequest.projectRoot);
      const xmlDir = path.join(resFolder, "xml");
      await fs.promises.mkdir(xmlDir, { recursive: true });
      // 매번 같은 고정 내용을 그대로 덮어쓰므로 여러 번 실행해도 누적되거나 깨지지 않는다.
      await fs.promises.writeFile(path.join(xmlDir, "shortcuts.xml"), SHORTCUTS_XML, { encoding: "utf8" });
      return config;
    },
  ]);
}

/** @type {import("@expo/config-plugins").ConfigPlugin} */
const withQuickRecordShortcut = (config) => {
  config = withQuickRecordShortcutStrings(config);
  config = withQuickRecordShortcutManifest(config);
  config = withQuickRecordShortcutXml(config);
  return config;
};

module.exports = createRunOncePlugin(withQuickRecordShortcut, "quick-record-shortcut", "1.0.0");
