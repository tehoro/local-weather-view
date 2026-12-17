// Starts the forecast publishing workflow on a Cloudflare schedule.
// GitHub's own cron is best-effort and can be late or skipped, so this
// Worker asks GitHub to run the workflow at the same times. The workflow
// queues runs per model and skips cycles it has already published, so a
// run started by both schedulers costs only a short no-op job.

// Cron minute to model, as in .github/workflows/forecast.yml.
const models = { 13: "hrrr", 17: "eu", 37: "ch1", 47: "cams", 27: "iconz" };

export function model(cron) {
  return models[cron.trim().split(/\s+/)[0]];
}

export async function dispatch(env, name) {
  if (!env.GITHUB_TOKEN) throw Error("GITHUB_TOKEN secret is not set");
  const workflow = name === "hrrr" ? "hrrr.yml" : env.WORKFLOW;
  const inputs = name === "hrrr" ? {} : { model: name };
  const response = await fetch(
    `https://api.github.com/repos/${env.REPO}/actions/workflows/${workflow}/dispatches`,
    {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: "Bearer " + env.GITHUB_TOKEN,
        "Content-Type": "application/json",
        "User-Agent": "lwv-dispatch",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      body: JSON.stringify({ ref: env.BRANCH || "main", inputs }),
    },
  );
  if (!response.ok)
    throw Error(
      `GitHub refused ${name} dispatch: ${response.status} ${(await response.text()).slice(0, 200)}`,
    );
  return response.status;
}

export default {
  async scheduled(event, env) {
    const name = model(event.cron);
    if (!name) throw Error("No model for cron " + event.cron);
    // Throwing marks the invocation as failed in the Cloudflare dashboard.
    console.log(name, await dispatch(env, name));
  },
};
