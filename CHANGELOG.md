# Changelog

All notable changes to this project are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]
### Added
- Basic e-commerce web application: sign-up, login and logout, home page with categories and product grid, and a per-user shopping cart with quantity change and remove, backed by PostgreSQL, with no checkout or payment (EPMEDUAI-2671)
- Unit, component, DB-backed integration and Playwright E2E test suites (DB-backed and E2E suites not yet run) (EPMEDUAI-2671)
### Security
- Passwords are hashed, sessions use an expiring cookie, sign-up and login are rate limited, and SQL uses parameterised queries (EPMEDUAI-2671)
### Known Issues
- Two Major defects, three failing acceptance criteria and a failing lint step are open; see the pull request for details (EPMEDUAI-2671)
