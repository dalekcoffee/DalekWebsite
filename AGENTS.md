# Git privacy

Use GitHub noreply addresses for both author and committer on every commit in this repository. Never push a branch that includes older commits with private email addresses.

In a fresh clone, set the local email to your own GitHub noreply address from https://github.com/settings/emails and enable the tracked hooks before committing. For dalekcoffee, run

```sh
git config --local user.email '78516780+dalekcoffee@users.noreply.github.com'
git config --local core.hooksPath .githooks
.githooks/check-email identity
```

Other contributors must substitute their own GitHub noreply address. Do not bypass the checks.
