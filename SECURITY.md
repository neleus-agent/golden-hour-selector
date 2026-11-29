# Security policy

## Reporting a vulnerability

Please report security problems privately through GitHub: open the **Security** tab of this
repository and choose **Report a vulnerability**. Do not open a public issue for a security problem.

Include what you found, how to reproduce it, and which version you used. You will get a reply on the
report itself.

## Supported versions

Only the latest release on the `main` branch receives security fixes.

## Scope

Golden Hour Selector runs entirely on your own computer: the MCP server talks over stdio, the dashboard
listens on `127.0.0.1` only, and your Spotify token stays in your user profile. Reports about the OAuth
flow, the token store, the dashboard, the history importer, CSV exports and anything an agent could be
tricked into doing through the MCP tools are all in scope.
