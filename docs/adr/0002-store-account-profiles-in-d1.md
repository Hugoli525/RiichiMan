# Store Account profiles in Cloudflare D1

RiichiMan chose Cloudflare D1 for the first Account release after evaluating MongoDB Atlas because D1 connects to the existing Worker through a binding and includes point-in-time recovery on the free tier. D1 will store the stable RiichiMan Account ID, its unique mapping to the Clerk user ID, and the Nickname. Clerk remains authoritative for authentication and the Username.
