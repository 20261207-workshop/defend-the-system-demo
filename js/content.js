export const CARDS = [
  {
    id: 'secrets',
    title: { ja: '秘密情報は止める、見つける、失効する', en: 'Stop, find, and revoke secrets' },
    body: {
      ja: 'Push Protection はプッシュ前に秘密情報を止めます。Secret Scanning は流出後の発見に役立ちますが、見つかったキーは失効し、変更も修正する必要があります。',
      en: 'Push Protection stops supported secrets before a push. Secret Scanning helps find exposed secrets, but the key still needs to be revoked and the change fixed.',
    },
  },
  {
    id: 'source',
    title: { ja: '検出と必須チェックを組み合わせる', en: 'Combine detection with required checks' },
    body: {
      ja: 'CodeQL の検出結果を Rulesets の必須チェックにすると、問題のある変更のマージを保留できます。手動修正や Copilot Autofix の提案を適用した後も、再チェックと再ビルドが必要です。',
      en: 'CodeQL findings can block a merge when Rulesets require the check. After a manual fix or an applied Copilot Autofix suggestion, run the checks and build again.',
    },
  },
  {
    id: 'branch',
    title: { ja: '保護された経路でマージする', en: 'Merge through a protected path' },
    body: {
      ja: 'Rulesets は直接プッシュを制限し、プルリクエストや必要なチェックを求められます。保護ルールだけでは脆弱性を見つけられないため、検出手段も組み合わせます。',
      en: 'Rulesets can restrict direct pushes and require pull requests or checks. Protection rules do not find vulnerabilities on their own, so pair them with detection.',
    },
  },
  {
    id: 'dependencies',
    title: { ja: '新しい依存と既存の依存を見守る', en: 'Watch new and existing dependencies' },
    body: {
      ja: 'Dependency Review は追加・変更される依存関係をレビューします。出荷後に判明した依存関係の脆弱性は Dependabot で確認し、更新後に再チェック・再ビルドします。',
      en: 'Dependency Review checks changed dependencies in a pull request. Dependabot can surface vulnerabilities discovered later; update the dependency and run checks and builds again.',
    },
  },
  {
    id: 'build',
    title: { ja: 'ビルドの権限とアクションを守る', en: 'Protect build permissions and actions' },
    body: {
      ja: 'ワークフローの権限は必要最小限にし、外部アクションはフル SHA に固定します。ビルド環境が侵害されると、正しいソースからでも危険な成果物が作られ得ます。',
      en: 'Grant workflows only the permissions they need and pin external actions to full commit SHAs. A compromised build can produce an unsafe artifact even from correct source.',
    },
  },
  {
    id: 'provenance',
    title: { ja: '証明書を作り、来歴を検証する', en: 'Attest and verify provenance' },
    body: {
      ja: 'Artifact Attestations は成果物の来歴を証明します。証明を作るだけでなく、デプロイ前に期待するリポジトリやビルドからの成果物か検証することが重要です。',
      en: 'Artifact Attestations provide provenance for an artifact. Before deployment, verify that the artifact came from the expected repository and build.',
    },
  },
  {
    id: 'delivery',
    title: { ja: '短命な認証とデプロイ承認', en: 'Short-lived credentials and deployment approval' },
    body: {
      ja: 'OIDC を使うと、長期保存したクラウドキーに頼らず短命な認証情報を取得できます。Environments の保護ルールで、本番へのデプロイに承認を求められます。',
      en: 'OIDC enables short-lived cloud credentials instead of stored long-lived keys. Environment protection rules can require approval before production deployment.',
    },
  },
  {
    id: 'balance',
    title: { ja: '守りながら安全に届ける', en: 'Protect and deliver safely' },
    body: {
      ja: '安全な変更を届けることも防御の目的です。すべてを止めるのではなく、保留理由を確認し、問題を修正して再検証してから出荷します。',
      en: 'Delivering safe changes is part of the goal. Instead of blocking everything, inspect holds, fix problems, and verify changes again before release.',
    },
  },
];

export const cardById = (id) => CARDS.find((card) => card.id === id) || null;
