# Groovy Bugz team development

This workflow applies to the Groovy Bugz team and collaborators the team has authorized.

## Making changes

1. Clone the team repository and follow the [local development setup](README.md#local-development).
2. Create a branch for your change. Run the relevant checks listed in the [README](README.md#checks-and-deployment).
3. Commit with a descriptive message, push the branch to the team repository and open a pull request against `main` for team review.
4. Verify the Vercel Preview before merging a production release.

## Project conventions

- Use `src/services/api.js` for frontend API calls. Keep pricing, request validation and authorization in the API.
- Use `requireAuth` for protected API routes and `requireAdmin` for staff-only operations.
- Keep credentials and customer data out of commits, issues and test fixtures. Use disposable test data for verification.

For a team bug report, include the affected environment, steps to reproduce, the expected and actual behavior, and a screenshot when it helps explain a UI issue.
