# GitHub publishing guide

Use this checklist to prepare and publish the complete LLM Darija Translator project for the assignment. It covers the Jakarta REST backend and the Chrome extension, PHP, Python, and React Native clients. The assignment also calls for a descriptive README, class and deployment diagrams, a five-minute demo video, and a GitHub repository link with commit history.

This guide assumes you want `docs/`, the root-level `project_2_requirements_LLM-powered_RESTful_Web_Service.pdf`, and local `.junie/` metadata to remain unpublished. The diagrams still need to be delivered, so make them available from the root `README.md` before publishing. These instructions prepare the project only; they do not create a repository or push it for you.

## 1. Protect your work and review the repository

Before rewriting history, make a full copy of the repository in a secure location outside this checkout. Include the `.git` directory and all current edits so you can recover both the existing commit history and uncommitted work. Keep this backup private and do not upload it. Do not overwrite an existing backup; choose a new destination.

This checkout has local, uncommitted changes to `.gitignore` and `README.md`, as well as an untracked `.junie/` directory. Review and retain those changes deliberately; do not discard them or stage everything indiscriminately. In particular, do not use `git add .` or `git add -A` as a shortcut.

From the repository root, inspect the current state:

```powershell
git status --short --branch
git remote -v
git diff -- .gitignore README.md
git diff --cached
```

The current checkout is on `main` and has no configured remote. Recheck both facts when you follow this guide, because your checkout may have changed. The `docs/` ignore rule currently present in `.gitignore` does not remove files already tracked in the current commit or earlier history; ignoring a path is not a history-sanitization step.

The intended public source tree includes `backend/` and all four client directories under `clients/`. Keep source, tests, and useful project setup information; exclude only the specified documentation directory, assignment PDF, and `.junie/` metadata. Do not delete the excluded local materials just to keep them off GitHub.

## 2. Prepare the public snapshot and clean Git history

History rewriting is destructive: it changes commit IDs, and a normal deletion commit would leave excluded files readable in earlier commits. Do not continue until you have a verified private backup. The commands below assume the source repository has no remote and has not been pushed; that is true of the inspected checkout. If `git remote -v` now shows a remote or anyone else has based work on this history, stop and coordinate before rewriting it.

### Make the public README self-contained

1. Edit `.gitignore` to keep the existing `docs/` rule and add root-anchored rules for the assignment PDF and local Junie metadata:

   ```gitignore
   docs/
   /project_2_requirements_LLM-powered_RESTful_Web_Service.pdf
   /.junie/
   ```

   Keep any other existing ignore rules. These rules prevent future accidental additions but do not remove already-tracked files; the history cleanup below is still required.

2. Edit the root `README.md`. Replace the links to `docs/class-diagram.puml` and `docs/deployment-diagram.puml` with the full class and deployment diagrams embedded directly in the README as GitHub-renderable Mermaid blocks. Use the local PlantUML files as the source so the published diagrams accurately represent the project. Remove links into `docs/`, including the link to `docs/demo-script.md`; the current README also links to `docs/run-guide.md`, which is not present in this checkout. Replace setup references with the root README's actual instructions and the existing READMEs under `backend/` and `clients/`, or copy any essential steps into the root README. Do not leave a link that will break when `docs/` is omitted.

3. Review all intended public edits, including the existing `.gitignore` and `README.md` changes and this guide. Stage only the exact files you intend to publish; for the current documentation changes, for example:

   ```powershell
   git add -- .gitignore README.md GITHUB_PUBLISHING_GUIDE.md
   git diff --cached --check
   git diff --cached
   ```

   If there are other legitimate changes, review and add each path explicitly. Do not stage `docs/`, the assignment PDF, `.junie/`, secrets, or unexplained files. Commit the reviewed public changes before the rewrite so they remain in the cleaned history:

   ```powershell
   git commit -m "Prepare project for GitHub publication"
   ```

### Rewrite and verify the history in an isolated copy

1. After committing the reviewed public changes in the original checkout, create a separate local clone to sanitize. Choose a sibling destination that does not already exist. The original checkout, its history, and its local `docs/` and PDF will remain untouched:

   ```powershell
   git clone --no-local . ..\assignment3-public
   Set-Location ..\assignment3-public
   ```

   Continue all cleanup and publishing steps from this `assignment3-public` directory, not from the original checkout. This local clone initially contains the old history and excluded tracked files, so do not configure a GitHub remote or push it until all cleanup checks pass.

2. Install Git Filter-Repo if `git filter-repo --version` is not available, following its official installation instructions. Confirm the clone is clean before continuing:

   ```powershell
   git status --short --branch
   git filter-repo --version
   ```

3. Remove the excluded directory and PDF from every rewritten ref in this clone. This replaces commit IDs; never run it on a repository that has already been shared without first coordinating with everyone using that history:

   ```powershell
   git filter-repo --path docs/ --path project_2_requirements_LLM-powered_RESTful_Web_Service.pdf --invert-paths
   ```

4. Confirm the excluded paths are no longer tracked or present in any objects reachable from the cleaned refs. Each search below should return no matching lines:

   ```powershell
   git ls-files | Select-String -Pattern '^(docs/|project_2_requirements_LLM-powered_RESTful_Web_Service\.pdf$|\.junie/)'
   git log --all --oneline -- docs/ project_2_requirements_LLM-powered_RESTful_Web_Service.pdf
   git rev-list --objects --all | Select-String -SimpleMatch 'docs/'
   git rev-list --objects --all | Select-String -SimpleMatch 'project_2_requirements_LLM-powered_RESTful_Web_Service.pdf'
   ```

   These checks concern Git's content, not whether private local copies exist on disk. The original checkout still has the local `docs/` and PDF; keep using that checkout for private materials and do not copy them into the sanitized clone. Keep `.junie/` local as well.

5. Verify the ignore rules apply, the root README has no remaining `docs/` links, and the rewritten branch is ready for review:

   ```powershell
   git check-ignore -v docs/class-diagram.puml project_2_requirements_LLM-powered_RESTful_Web_Service.pdf .junie/plans/github-publishing-instructions.md
   Select-String -Path README.md -Pattern 'docs/'
   git status --short --branch
   git log --oneline --decorate -10
   ```

   `git check-ignore` should show the matching rules; the README search should print no matches. Inspect the final status and recent log to ensure the intended source and documentation commits remain. Git Filter-Repo may remove the clone's local-source `origin`; inspect `git remote -v` and do not push to the original checkout. If any excluded path is still tracked or appears in the rewritten object listing, do not publish until you have resolved it and repeated the checks.

## 3. Validate, publish, and submit

Run the following checks from the root of the sanitized `assignment3-public` clone. Install the project prerequisites listed in the README first; these commands validate the source and client tests, not a live Gemini translation:

```powershell
mvn -f backend\pom.xml test
npm --prefix clients/chrome-extension test
python -m unittest discover -s clients/python/tests -p 'test_*.py'
npm --prefix clients/mobile test
Push-Location clients/mobile
npx expo install --check
npx expo export --platform android --output-dir .expo\export-check
Pop-Location
php -l clients/php\index.php
```

Also manually smoke-test the Chrome side panel, PHP page, and React Native app on the browsers/devices available to you. Confirm the API setup and error behavior, but never put real credentials in the repository. Record any environment-specific checks you could not run rather than claiming they passed.

Before publishing, review the entire cleaned Git history—not just the current files—with a reputable secret scanner such as Gitleaks, and inspect the source and README for API keys, passwords, access tokens, private URLs, or personal data. `API_USERNAME`, `API_PASSWORD`, and `GEMINI_API_KEY` belong in runtime environment variables or a secret manager, not source code, examples with real values, screenshots, or the demo. If you discover a credential that was committed, revoke/rotate it and remove it from the history before pushing. Enable GitHub secret scanning and push protection if available for the repository.

### Create the GitHub repository and push

1. On GitHub, create a new repository under the account or organization required by your course. Choose the visibility required by the instructor. Create it empty: do not initialize it with a README, license, or `.gitignore`, because this project already has its own files and rewritten history.
2. In the sanitized clone, confirm you are on `main`, the working tree is clean, and the exclusion/history checks above still pass:

   ```powershell
   git branch --show-current
   git status --short --branch
   git remote -v
   ```

   If `origin` still points to the local source checkout, remove that remote in this sanitized clone only with `git remote remove origin`. Do not remove or change remotes in the original checkout. Do not continue if a GitHub remote already has unrelated commits.
3. Add the URL of the empty GitHub repository and push only the cleaned `main` branch:

   ```powershell
   git remote add origin 'https://github.com/OWNER/REPOSITORY.git'
   git push -u origin main
   ```

   Replace the placeholder URL with the repository URL GitHub provides. Do not use `git push --mirror`, `git push --all`, or a force push for this first publication.
4. Open the GitHub repository and verify the README renders, both diagrams appear, the links work, and the backend plus all four client source directories and their tests are present. Check the visible commit history and confirm `docs/`, the assignment PDF, and `.junie/` are not in the repository. Keep the original local checkout and private backup separate from the published clone.

### Demo and final hand-in

- Record the assignment's five-minute walkthrough after confirming the demo environment works. Keep API keys, passwords, personal information, and private configuration out of the recording.
- Host the video somewhere the instructor can access (for example, an unlisted video link if permitted). Do not add the recording to `docs/` or the Git repository; add its share link to the root README or the assignment submission.
- Before submission, check that the README describes the backend and all clients, prerequisites, setup/run instructions, environment variables without real secrets, tests, class and deployment diagrams, and the demo link. Verify no published README links point into `docs/`.
- Submit the GitHub repository URL through the course's required channel, and confirm the instructor has access if the repository is private. Include the demo link and any required notes about checks that could not be run.
