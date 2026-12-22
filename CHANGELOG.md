# Changelog

All notable changes to MAISON are documented here.

The format loosely follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- Open-source project documentation
- Contribution guidelines
- Security policy
- Code of conduct
- Issue templates
- Pull request template
- Dependabot configuration
- Architecture documentation
- Deployment documentation
- 3D homepage: scroll through the front door and four rooms, one per
  department, by day or in the evening. Visitors who prefer less motion, are
  on a slow connection or have no graphics card see photographs instead
- The shop room by room: each department is a wall in its homepage colour, with
  its pieces hung like framed pictures and a door to every other room. A colour
  with its own photos gets its own picture, and opens the product in that colour
- "Tell me when it opens" for a department with nothing in it yet

### Changed

- The shop's filters are gone while there is little to filter. A list longer
  than 24 pieces can be narrowed by price, and a department links to its
  categories once one of them has four pieces
- "Bag" instead of "cart" in the header, on the bag page and in messages
- The footer's links sit in two columns on phones
- The homepage no longer waits for products to load before showing anything
- The cookie notice is a slim bar on every screen size, so it no longer covers
  buttons on laptops

### Fixed

- Links to another page open it at the top, not part of the way down
- Back returns to the same place on the homepage, and now in the shop too
- Recently viewed pieces no longer all say "Sold out"
- Membership plans can be read without signing in
- Orders, Wishlist and the other account pages ask signed-out visitors to sign
  in, then open, instead of showing "page not found"
- A heart takes signed-out visitors to sign in, instead of saying "added"
- A search that finds nothing no longer calls unreviewed pieces "best rated"
- Prices in headings use full-height figures: ₹11,495 no longer reads as ₹II,495

### Planned

- Public demo account
- Expanded automated tests
- More architecture diagrams
- Improved observability

## [0.1.0] - Initial Public Release

### Added

- Customer authentication
- Google OAuth
- TOTP two-factor authentication
- Product catalogue
- Search and filtering
- Wishlist
- Cart
- Checkout
- Orders
- Returns
- Refunds
- Real-time order updates
- Redis caching
- Elasticsearch
- Cashfree payments
- AWS S3 uploads
- AI-assisted review summaries
- Admin dashboard
- Analytics
- Background email jobs
- Swagger API documentation
