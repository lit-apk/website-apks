
/**
 * Welcome to Cloudflare Workers!
 *
 * - Run `npm run dev` in your terminal to start a development server
 * - Open a browser tab at http://localhost:8787/ to see your Durable Object in action
 * - Run `npm run deploy` to publish your application
 *
 * Bind resources to your worker in `wrangler.jsonc`. After adding bindings, a type definition for the
 * `Env` object can be regenerated with `npm run cf-typegen`.
 *
 * Learn more at https://developers.cloudflare.com/durable-objects
 */

const Org = 'lit-apk'
const GitPlat = 'https://github.com/'

function baseTemplate(extraHead: string, body: string): string {
  return `
<!DOCTYPE html>
<html lang="en">
	<head>
		<meta charset="UTF-8" />
		<meta name="viewport" content="width=device-width, initial-scale=1.0" />
		<link rel="icon" type="image/x-icon" href="https://lit.lighilit.top/favicon.ico">
		<title>lit-apks</title>
		${extraHead}
	</head>
	<body>
	  ${body}
	</body>
</html>`;
}
function p404(pkg: string): string {
  const lt = '&lt;'
  const sym = lt + lt + ' ';
  return baseTemplate('', `
<p>Releases for "${pkg}" project not found.</p>
<p><i>Maybe misspelt?<i></p>
<button onclick="window.location ='/';">${sym}Click Here</button> for all apk releases
  `);
}
function template(src: string, scriptType: string = ""): string {
  return baseTemplate(`
		<script type="${scriptType}">
		${src}
		</script>
	`, `
	  <header id="proj-desc"></header>
		<main><ul id="list"> </ul></main>
  `);
}

const js_projDetail = (urlPrefix: string, proj: string) => `
  const header = document.getElementById('proj-desc');
	header.innerHTML = 'Releases of <a href="${urlPrefix}/${proj}"/>${proj}</a>:'
`

const DefHrefItExpr = "`./${it}/`"
const NewLineLit = '"\\n"'
const utilsSrc = `
export function renderListFrom(list_string, hrefMapper = (it)=>${DefHrefItExpr}, parentId = 'list') {
	const parent = document.getElementById(parentId);
	// if (parent == null) throw new Error('failed to get list DOM with id ' + parentId);
	const ls = list_string.split(${NewLineLit}).map(v => v.trim()).filter(Boolean);
	for (const i of ls) {
		const a = document.createElement('a');
		a.href = hrefMapper(i);
		a.textContent = i;
		const item = document.createElement('li');
		item.appendChild(a);
		parent.appendChild(item);
	}
}
`

const getApkName = (firstPathPart: string) =>
	firstPathPart.endsWith('_watch') ? 'app-release.rpk' : 'app-release.apk';

const respHtml = (html: string, status = 200) =>
	new Response(html,  {
		headers: { "Content-Type": "text/html;charset=UTF-8" },
		status: status,
	});

function respHtmlWithScript(list_string: string, hrefItExpr = DefHrefItExpr, extraScript = ''): Response {
	const html = template(
		utilsSrc+';\n'+extraScript+`;
			renderListFrom(\`${list_string}\`, it=>(${hrefItExpr}));
			`,
		"module"
	);
	return respHtml(html);
}

function removeSuffixSlash(version: string): string {
	const hi = version.length-1
  if (version[hi] == '/') version = version.slice(0, hi);
	return version;
}

async function listUnder(env: Env, dir: string, cursor: string|undefined = undefined): Promise<string[]> {
	const objects = await env.MY_BUCKET.list({prefix: dir, delimiter: '/', cursor: cursor});
	const repos = objects.delimitedPrefixes
		.map(removeSuffixSlash);
	if (objects.truncated)
		return repos.concat(await listUnder(env, dir, objects.cursor));
	return repos;
}

// may return `[]` if such `dir` not exists
const listAsRes = async (env: Env, dir: string) => (await listUnder(env, dir)).join('\n');

export default {
	/**
	 * This is the standard fetch handler for a Cloudflare Worker
	 *
	 * @param request - The request submitted to the Worker from the client
	 * @param env - The interface to reference bindings declared in wrangler.jsonc
	 * @param ctx - The execution context of the Worker
	 * @returns The response to be sent back to the client
	 */
	async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
		const { pathname } = new URL(request.url);

		const path = pathname.substring(1)
		// no need to handle ico, see template above
		//if (path == 'favicon.ico') return new Response('Not found', {status: 404});

		if (path == '') {
			const s = await listAsRes(env, '');  // list root
			return respHtmlWithScript(s, DefHrefItExpr, js_projDetail(GitPlat, Org));
		}

		// /{pkg}[/{version}]
		const bucket_url = env.BUCKET_URL;
		let [pkg, version] = path.split('/', 2);
		const apk_name = getApkName(pkg);
		if (version !== undefined && version != '') {
			version = removeSuffixSlash(version);
			return Response.redirect(`${bucket_url}/${pkg}/${version}/${apk_name}`, 302)
		}
		// `/pkg` or `/pkg/`
		const s = await listAsRes(env, pkg + '/');  // list pkg/
		if (s.length == 0) {
			return respHtml(p404(pkg), 404);
		}
		return respHtmlWithScript(s, '`' + `${bucket_url}/` + '${it}/' + apk_name + '`',
			js_projDetail(`${GitPlat}/${Org}`, pkg)
		);
	},
} satisfies ExportedHandler<Env>;
