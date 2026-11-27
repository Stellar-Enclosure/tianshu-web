import {mkdir, readFile, stat} from 'node:fs/promises'
import {resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'

export async function preparePermissionBuild() {
  if (process.env.PAC_SDK_DIR && process.env.PAC_TOOLCHAIN_LOCK && process.env.PAC_CONTRACT_ARTIFACT) return
  const root = process.cwd()
  process.env.PAC_TOOLCHAIN_LOCK ??= resolve(root, 'permission-toolchain.lock.json')
  const lock = JSON.parse(await readFile(process.env.PAC_TOOLCHAIN_LOCK, 'utf8'))
  if (lock.mode !== 'PINNED_COMMIT' || !/^[a-f0-9]{40}$/.test(lock.sdk?.commit ?? '')) {
    throw new Error('PINNED_PERMISSION_TOOLCHAIN_REQUIRED')
  }
  const generated = resolve(root, '.generated/permission-tools')
  await mkdir(generated, {recursive: true})
  if (!process.env.PAC_SDK_DIR) {
    const sdk = resolve(generated, 'web-sdk')
    const ca = process.env.INTERNAL_CA_CRT ?? process.env.NPM_CONFIG_CAFILE
    const tls = ca ? ['-c', 'http.sslCAInfo=' + ca] : []
    const git = args => execFileSync('git', [...tls, ...args], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}).trim()
    try { await stat(resolve(sdk, '.git')) }
    catch {
      await mkdir(sdk)
      git(['init', '--quiet', sdk])
      git(['-C', sdk, 'remote', 'add', 'origin', 'https://gitlab.svc.internal.egon.top/stellar-enclosure/web-sdk.git'])
      const auth = process.env.CI_JOB_TOKEN
        ? ['-c', 'credential.helper=', '-c', 'credential.helper=!f() { printf "username=gitlab-ci-token\\npassword=%s\\n" "$CI_JOB_TOKEN"; }; f']
        : []
      git([...auth, '-C', sdk, 'fetch', '--quiet', '--depth', '1', 'origin', lock.sdk.commit])
      git(['-C', sdk, 'checkout', '--quiet', '--detach', 'FETCH_HEAD'])
    }
    if (git(['-C', sdk, 'rev-parse', 'HEAD']) !== lock.sdk.commit) throw new Error('PERMISSION_SDK_COMMIT_MISMATCH')
    if (!await stat(resolve(sdk, 'node_modules')).catch(() => null)) {
      execFileSync('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], {cwd: sdk, stdio: 'inherit'})
    }
    process.env.PAC_SDK_DIR = sdk
  }
  if (!process.env.PAC_CONTRACT_ARTIFACT) {
    const artifact = resolve(generated, 'permission-contract.jar')
    const digest = bytes => createHash('sha256').update(bytes).digest('hex')
    const valid = await readFile(artifact).then(bytes => digest(bytes) === lock.contract.sha256).catch(() => false)
    if (!valid) {
      const user = process.env.CNPL_NEXUS_USERNAME
      const password = process.env.CNPL_NEXUS_PASSWORD
      const ca = process.env.INTERNAL_CA_CRT ?? process.env.NPM_CONFIG_CAFILE
      if (!user || !password || !ca || /[\r\n"]/.test(user + password)) throw new Error('NEXUS_PERMISSION_CONTRACT_AUTH_REQUIRED')
      const config = 'user = "' + user + ':' + password + '"\n'
      const url = 'https://nexus.svc.internal.egon.top/repository/maven-public/top/egon/stellar-enclosure-tianquan-jianshen-contract/0.0.1/stellar-enclosure-tianquan-jianshen-contract-0.0.1.jar'
      execFileSync('curl', ['--config', '-', '--cacert', ca, '--proto', '=https', '--fail', '--silent', '--show-error',
        '--max-filesize', '67108864', '--output', artifact, url], {input: config, stdio: ['pipe', 'inherit', 'inherit']})
      if (digest(await readFile(artifact)) !== lock.contract.sha256) throw new Error('CONTRACT_ARTIFACT_DIGEST_MISMATCH')
    }
    process.env.PAC_CONTRACT_ARTIFACT = artifact
  }
  process.env.PAC_BUILD_ID ??= process.env.CI_PIPELINE_ID
    ? 'gitlab-' + process.env.CI_PIPELINE_ID + '-' + process.env.CI_JOB_ID
    : 'local-' + Date.now()
}
