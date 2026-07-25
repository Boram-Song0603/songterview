import { useState } from 'react';
import {
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';

// Phase 0.5: 오디오 저장소를 Vercel Blob에서 Cloudflare R2(Presigned PUT)로 교체했다.
// @vercel/blob/client는 더 이상 이 앱에 의존성으로 포함하지 않는다 (docs/DECISIONS.md 참고).
// R2 업로드는 SDK 없이 순수 fetch/expo-file-system만으로 이뤄진다 — Hermes 번들링 문제가
// 애초에 생길 수 없는 구조다 (presigned URL에 그냥 PUT 요청만 보내면 된다).
import * as FileSystem from 'expo-file-system/legacy';

type LogEntry = { id: number; text: string };
type SizeLabel = '1MB' | '5MB' | '20MB';

const TARGET_BYTES: Record<SizeLabel, number> = {
  '1MB': 1 * 1024 * 1024,
  '5MB': 5 * 1024 * 1024,
  '20MB': 20 * 1024 * 1024,
};

const BASE64_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

let logCounter = 0;

/** 보안이 필요 없는 테스트용 noteId이므로 Math.random 기반 UUID v4로 충분하다. */
function generateTestUuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/** targetBytes를 3의 배수로 내림해 패딩 없는 정확한 길이의 base64 문자열을 만든다. */
function buildBase64Content(targetBytes: number): { base64: string; byteLength: number } {
  const byteLength = targetBytes - (targetBytes % 3);
  const base64Length = (byteLength / 3) * 4;
  const repeats = Math.ceil(base64Length / BASE64_CHARS.length);
  const base64 = BASE64_CHARS.repeat(repeats).slice(0, base64Length);
  return { base64, byteLength };
}

export default function App() {
  const [backendUrl, setBackendUrl] = useState('');
  const [deviceToken, setDeviceToken] = useState('');
  const [logs, setLogs] = useState<LogEntry[]>([
    {
      id: -1,
      text:
        '[안내] 이 화면은 R2 Presigned PUT 업로드 실험 전용입니다. Backend URL과 Device Token을 ' +
        '입력한 뒤 크기별 버튼을 눌러 업로드 -> confirm-upload 왕복을 확인하세요.',
    },
  ]);

  const log = (text: string) => {
    logCounter += 1;
    setLogs((prev) => [...prev, { id: logCounter, text }]);
  };

  const createTestFile = async (
    targetBytes: number,
    label: string
  ): Promise<{ uri: string; byteLength: number }> => {
    const dir = FileSystem.cacheDirectory;
    if (!dir) throw new Error('cacheDirectory를 사용할 수 없습니다.');
    const uri = `${dir}phase-05-test-${label}.bin`;
    const { base64, byteLength } = buildBase64Content(targetBytes);
    await FileSystem.writeAsStringAsync(uri, base64, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return { uri, byteLength };
  };

  const runUploadTest = async (sizeLabel: SizeLabel) => {
    if (!backendUrl || !deviceToken) {
      log(`[${sizeLabel}] Backend URL / Device Token을 먼저 입력하세요.`);
      return;
    }

    const noteId = generateTestUuid();
    log(`[${sizeLabel}] 테스트 파일 생성 중 (noteId=${noteId})...`);
    let fileUri: string;
    let byteLength: number;
    try {
      const created = await createTestFile(TARGET_BYTES[sizeLabel], sizeLabel);
      fileUri = created.uri;
      byteLength = created.byteLength;
      log(`[${sizeLabel}] 파일 생성 완료: ${(byteLength / 1024 / 1024).toFixed(2)}MB`);
    } catch (err) {
      log(`[${sizeLabel}] 파일 생성 실패: ${String(err)}`);
      return;
    }

    log(`[${sizeLabel}] 1) POST /api/r2/upload-url 요청 중...`);
    let uploadUrl: string;
    let pathname: string;
    try {
      const res = await fetch(`${backendUrl}/api/r2/upload-url`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deviceToken}`,
        },
        body: JSON.stringify({
          noteId,
          contentType: 'application/octet-stream',
          contentLength: byteLength,
        }),
      });
      if (!res.ok) {
        log(`[${sizeLabel}] upload-url 실패: HTTP ${res.status} — ${await res.text()}`);
        return;
      }
      const data = (await res.json()) as { uploadUrl: string; pathname: string; expiresAt: string };
      uploadUrl = data.uploadUrl;
      pathname = data.pathname;
      log(`[${sizeLabel}] presigned URL 발급됨. pathname=${pathname}, 만료=${data.expiresAt}`);
    } catch (err) {
      log(`[${sizeLabel}] upload-url 요청 실패: ${String(err)}`);
      return;
    }

    log(`[${sizeLabel}] 2) expo-file-system uploadAsync로 R2에 직접 PUT 중...`);
    try {
      const result = await FileSystem.uploadAsync(uploadUrl, fileUri, {
        httpMethod: 'PUT',
        uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
        headers: { 'Content-Type': 'application/octet-stream' },
      });
      log(`[${sizeLabel}] 업로드 응답 status=${result.status}`);
      if (result.status < 200 || result.status >= 300) {
        log(`[${sizeLabel}] 업로드 실패로 판단, confirm-upload는 호출하지 않습니다.`);
        return;
      }
    } catch (err) {
      log(`[${sizeLabel}] 업로드 실패: ${String(err)}`);
      return;
    }

    log(`[${sizeLabel}] 3) POST /api/r2/confirm-upload 호출 중...`);
    try {
      const res = await fetch(`${backendUrl}/api/r2/confirm-upload`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deviceToken}`,
        },
        body: JSON.stringify({ noteId }),
      });
      const data = await res.json();
      log(`[${sizeLabel}] confirm-upload 결과 (HTTP ${res.status}): ${JSON.stringify(data)}`);
    } catch (err) {
      log(`[${sizeLabel}] confirm-upload 요청 실패: ${String(err)}`);
    } finally {
      await FileSystem.deleteAsync(fileUri, { idempotent: true });
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <Text style={styles.title}>R2 Presigned PUT 업로드 실험 (Phase 0.5)</Text>
        <Text style={styles.subtitle}>
          정식 녹음 화면이 아닙니다. 크기별로 테스트 파일을 만들어 R2에 직접 업로드하고
          서버의 confirm-upload 검증까지 왕복하는 디버그 화면입니다.
        </Text>

        <TextInput
          style={styles.input}
          placeholder="Backend URL (예: http://192.168.0.10:3000)"
          value={backendUrl}
          onChangeText={setBackendUrl}
          autoCapitalize="none"
        />
        <TextInput
          style={styles.input}
          placeholder="Device Access Token"
          value={deviceToken}
          onChangeText={setDeviceToken}
          autoCapitalize="none"
          secureTextEntry
        />

        <View style={styles.buttonRow}>
          <TouchableOpacity style={styles.button} onPress={() => runUploadTest('1MB')}>
            <Text style={styles.buttonText}>1MB</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.button} onPress={() => runUploadTest('5MB')}>
            <Text style={styles.buttonText}>5MB</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.button} onPress={() => runUploadTest('20MB')}>
            <Text style={styles.buttonText}>20MB</Text>
          </TouchableOpacity>
        </View>

        <ScrollView style={styles.log}>
          {logs.map((entry) => (
            <Text key={entry.id} style={styles.logLine}>
              {entry.text}
            </Text>
          ))}
        </ScrollView>
        <StatusBar style="auto" />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#111' },
  container: { flex: 1, padding: 16 },
  title: { color: '#fff', fontSize: 18, fontWeight: '600', marginBottom: 4 },
  subtitle: { color: '#aaa', fontSize: 12, marginBottom: 12 },
  input: {
    backgroundColor: '#222',
    color: '#fff',
    borderRadius: 6,
    padding: 10,
    marginBottom: 8,
  },
  buttonRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  button: {
    flex: 1,
    backgroundColor: '#2563eb',
    padding: 12,
    borderRadius: 6,
    alignItems: 'center',
  },
  buttonText: { color: '#fff', fontWeight: '600' },
  log: { flex: 1, backgroundColor: '#000', borderRadius: 6, padding: 8 },
  logLine: { color: '#0f0', fontSize: 11, fontFamily: 'monospace', marginBottom: 4 },
});
