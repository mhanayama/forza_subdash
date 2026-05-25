# Forza SubDash

Forza Horizon 6 の UDP Data Out を受信して、Windows 11 のサブディスプレイに速度、ギア、RPM、ペダル入力、タイヤ温度を表示する Electron + TypeScript + React アプリです。

現在の parser は FH6 の実走行キャプチャで確認しつつ、既知の FH5 互換 Horizon Dash packet layout をベースにしています。今後の packet format 差分に備え、`TelemetryParser` を差し替えられる構成にしています。未知の packet length はアプリを落とさず `packet-dumps/unknown` に保存します。

## Demo

[![Forza SubDash demo](https://img.youtube.com/vi/QGpRsuQrqcg/maxresdefault.jpg)](https://youtu.be/QGpRsuQrqcg)

## 開発起動

```powershell
npm install
npm run dev
```

Windows では以下をダブルクリックして起動できます。

```text
start-forza-subdash.bat
```

`npm` が見つからない場合、起動スクリプトは `winget` で Node.js LTS をインストールします。`node_modules` が無い場合は `npm install` も自動実行します。

PowerShell から起動する場合:

```powershell
.\start-forza-subdash.ps1
```

ビルド確認:

```powershell
npm run typecheck
npm test
npm run build
```

## Forza 側の設定

Forza の `Settings` から `HUD and Gameplay` または `Gameplay & HUD` の UDP telemetry / Data Out を設定します。

- Data Out: `On`
- Data Out IP Address: `127.0.0.1`
- Data Out IP Port: `5300`
- Packet Format が選べるタイトルでは `Car Dash`

別 PC で受信する場合は、IP Address を受信 PC の LAN IP に変更し、Windows Defender Firewall で UDP port を許可してください。

## 設定ファイル

設定はプロジェクト直下の `config.json` で管理します。開発中は `C:\dev\simhub\config.json` を編集してください。

```json
{
  "udpPort": 5300,
  "parserName": "forza-horizon-6",
  "rawPacketLogging": false,
  "debugTelemetryLogging": false,
  "debugTelemetrySampleEvery": 15,
  "tireTempSmoothingFactor": 0.25,
  "voiceAlerts": {
    "shift": {
      "enabled": true,
      "volume": 0.85
    },
    "reverse": {
      "enabled": true,
      "volume": 0.85
    },
    "tireHot": {
      "enabled": true,
      "volume": 0.85
    },
    "tireCold": {
      "enabled": true,
      "volume": 0.85
    }
  },
  "telemetryRelay": {
    "enabled": true,
    "host": "0.0.0.0",
    "port": 5311,
    "historySeconds": 60
  },
  "window": {
    "frameless": true,
    "fullscreen": false,
    "alwaysOnTop": false,
    "bounds": {
      "width": 2194,
      "height": 629
    }
  }
}
```

`frameless`、`fullscreen`、`alwaysOnTop` はこの JSON で切り替えます。終了時に前回の位置とサイズを保存し、次回起動時に復元します。frameless の場合も上端の細いバーを掴んでウィンドウを移動できます。

3840x1100 / 175% スケールの小型ウルトラワイドでは、Windows 上の有効サイズはおおよそ `2194x629` です。既存の `config.json` がある場合は `bounds` をこの値に近づけると、ウルトラワイド用の compact 表示になります。

`voiceAlerts` はメインダッシュボードの警告音声です。`shift` は変速点滅のタイミングで "Shift"、`reverse` はリバースギアに入った瞬間に "Reverse" を2回発話します。`tireHot` はいずれかのタイヤが `109C` 以上になった時に "Tire hot" を発話し、`107C` 未満に下がるまで再発話しません。`tireCold` はいずれかのタイヤが `60C` 未満になった時に "Tire cold" を発話し、`62C` 以上に戻るまで再発話しません。`volume` は `0` から `1` で指定します。

## raw packet dump

`config.json` の `rawPacketLogging` を `true` にして起動すると、受信した raw UDP packet をすべて保存します。

- 全 packet: `packet-dumps/raw/*.bin`
- 未知 length: `packet-dumps/unknown/*.bin`
- parse error: `packet-dumps/parse-error/*.bin`

保存先は Electron userData 配下です。FH6 の packet 差分を検証したい時は `rawPacketLogging` を有効化し、packet length と offset を確認してください。設定自体はプロジェクト直下の `config.json` で切り替えます。

## telemetry debug dump

RPM や offset の検証には `debugTelemetryLogging` を使います。

```json
{
  "debugTelemetryLogging": true,
  "debugTelemetrySampleEvery": 15
}
```

`debugTelemetrySampleEvery` は何 packet に 1 回保存するかです。Forza はおおよそ 60Hz で送るため、`15` なら約 4Hz で記録します。

保存先:

```text
%APPDATA%\forza-subdash\packet-dumps\debug\telemetry-debug.jsonl
```

1 行 1 packet の JSON Lines 形式で、以下を含みます。

- parser 後の `TelemetryFrame`
- raw の `currentEngineRpm` / `engineMaxRpm` / `speed` / `gear` / tire temperature
- RPM 候補の float offset
- packet tail の float / byte 候補

検証したいときは、ゲーム内で数秒走ってからこの `telemetry-debug.jsonl` を確認してください。

## 別端末の履歴グラフ

メインPCでアプリを起動すると、telemetry relay が HTTP/SSE で履歴ビューを配信します。

```json
{
  "telemetryRelay": {
    "enabled": true,
    "host": "0.0.0.0",
    "port": 5311,
    "historySeconds": 60
  }
}
```

別端末のブラウザで以下を開きます。

```text
http://メインPCのLAN IP:5311/history
```

例:

```text
http://192.168.1.20:5311/history
```

表示項目:

- Speed
- RPM
- Throttle / Brake / Handbrake
- Steering
- Power / Torque
- Tire temperatures
- G force

別端末から開けない場合は、Windows Defender Firewall で TCP `5311` を許可してください。

## parser 差し替え

parser は `src/main/telemetryParser/types.ts` の interface に従います。

```ts
interface TelemetryParser {
  readonly name: string;
  canParse(buffer: Buffer): boolean;
  parse(buffer: Buffer, receivedAt?: number): TelemetryFrame;
}
```

FH6 の packet layout が現在の Horizon Dash 互換 parser から変わった場合:

1. `src/main/telemetryParser/forzaHorizon6Parser.ts` を追加、または既存の `forzaHorizonParser.ts` を更新する
2. packet offset をその parser 内だけに閉じ込める
3. `src/main/telemetryParser/index.ts` の factory に parser 名を追加する
4. `config.json` の `parserName` を変更する
5. raw dump と単体テストで値域正規化を確認する

UI は `TelemetryFrame` だけを見るため、packet offset の変更は renderer に漏れません。

## 実装メモ

- UDP 受信は Node.js `dgram`
- renderer 更新は Electron IPC
- byte order は little endian
- FH6 parser は現在確認できている 323 byte の Horizon Dash packet を基準に、長い packet でも共有フィールドを読みます
- `forza-horizon-5` は互換 alias として残しています
- tire temperature は Horizon Data Out 側の Fahrenheit 値を Celsius に変換して表示します。raw が未設定の `0` の場合は空表示にします
- 確定しきれない packet 差分は raw dump で検証できるよう、unknown packet を保存します
