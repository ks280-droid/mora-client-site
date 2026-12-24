# Static website releases

## One-time activation

1. Review the changes on a branch. Require the Website checks and deployment workflow's checks job to pass on the pull request. Confirm Chrome is available on the runner.
2. Before merging to main, change Settings → Pages → Build and deployment → Source to GitHub Actions. The previous branch publisher bypasses the workflow. Restrict the github-pages environment to main.
3. Merge the reviewed changes. Verify the checks job, Pages deployment, live calculator and PDF. Check the next weekly refresh and compare its data with the published JSON. No server or CRM credentials are needed.

## Routine operation

Pull requests run offline data checks, Node tests and the Chrome suite. The main branch publishes only the tested public assets. The Monday refresh runs the same workflow after downloading ERCOT data, then commits validated JSON and deploys the tested snapshot. The bot push does not trigger a separate release.

If a run fails, inspect the failed step. Rerun the weekly workflow for a transient source error. For a release failure after the data commit, rerun Website checks and deployment on the current main revision. To roll back a code change, revert it through a reviewed pull request. Keep branch publishing disabled.
