# Software Factory

AI agents build a small web app from its signed design. Code checks everything they write, and a security reviewer approves what goes out.

It's a feature in Build and test, off until an admin turns it on in Platform, Features. Why it's built this way is in [016](decisions/016-software-factory.md).

## 1. Who does what

There are no new roles and no new portal.

| Who | Where | What they do |
| --- | --- | --- |
| Delivery lead | Requester portal, on the request | Presses **Build**, watches it, and stops it or tries again |
| Security reviewer | Reviewer portal, **Builds** | Reads what needs a person, and approves the one release or sends it back |
| Sponsor | Requester portal, on the request | Accepts the test results, as for any build |

Nobody approves a build they started or run. The server checks it.

## 2. The agents

| Agent | What it does | What it can't do |
| --- | --- | --- |
| **Planner** | Splits the signed design into issues, each tied to its must-haves | Add anything the design doesn't say |
| **Builder** | Writes the code for one issue | Touch the tests, the template or the list of packages |
| **Verifier** | Writes the tests from the must-haves, without seeing the code being written | Change the code |
| **Gatekeeper** | Reads each change for security, after the scans | Approve anything. It can only stop a change or let it go on to the next step |

None of them has a tool, a key or a way to merge. They answer with files, and code decides which ones are kept.

## 3. How a build goes

1. **Plan:** the planner splits the design into issues.
2. **Build:** each issue is written and tested on its own branch, one at a time.
3. **Gate:** every gate runs on it. A failure goes back to the agents with the reason. After four tries it waits for the delivery lead.
4. **Merge:** code merges it. A change to who can do what, one that handles a secret, or one that failed twice waits for a security reviewer first.
5. **Release:** every gate runs again on the whole app. Passed, it's one release for a security reviewer, with its evidence pack.
6. **Accept:** once approved, the test results go on the request for the sponsor to accept.

If the signed design changes, the build stops and can't be released.

## 4. The gates

| Gate | What it looks for |
| --- | --- |
| Code | Unsafe patterns, and anything outside what the template allows |
| Secrets | Keys and passwords, in every file and the whole history |
| Dependencies | Packages with known problems |
| Infrastructure | Unsafe settings in Terraform and container files |
| AI instructions | Words in the files that are aimed at an AI |
| Tests | Every test passes, and each must-have has one |
| Security review | The gatekeeper's reading of the change |

A high finding stops it. So does a gate that couldn't finish: no answer is never a pass. The tests run in a process of their own with no network, files or keys.

**On your own repository:** the first five gates run on any checkout, with no model and no cost.

```
npm run gate:security -- --folder ../my-app --report gate.md
```

[`action.yml`](../packages/factory/action.yml) runs the same thing in a pipeline.

## 5. The stop switch

**Stop everything**, on Builds, stops every agent and holds every release at once. Only a security reviewer can let them go on, and each build picks up where it was. A held build can't have its results accepted or go live, even with the feature turned off.

## 6. Trying it

```
npm run factory:drill -- --only planted
npm run factory:drill -- --only build --on plan
```

The first puts six holes in on purpose and checks the gate stops each one. It costs nothing. The second builds a small meeting room page on your own Claude plan.

## 7. What it doesn't do yet

- **Nothing is deployed.** A release is an approved commit with its evidence. It doesn't reach a cloud account.
- **The repository is local.** Each build has its own Git repository in arch-desk's file store, where the app on GitHub and the landing zone will go.
- **One kind of app:** a small web app on the built-in template, with no packages of its own.
- **One issue at a time.**
- **No scanner for Python or other languages.** The report says which files nobody checked.
- **The server needs Git and the two scanners.** The container image doesn't have them, so there a scan can't finish and nothing passes.
- **The test process is a limit inside Node,** not a separate machine. Use a container with no network before building anything that matters.
