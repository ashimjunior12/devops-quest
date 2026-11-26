/* ===================== ACT 2 · BUILD & SHIP ===================== */
LEVELS.push(
/* ---------- 9 ---------- */
{
  id: "app", act: 1, icon: "🧩", color: "#c6f28b", title: "Hello, App", topic: "How apps run: build, config, env vars, environments",
  part: { icon: "🧩", label: "App runs anywhere" },
  blurb: "Learn how an app is installed, tested, built and started, and where its settings live.",
  gameName: "Run CatShop by hand, then sort settings into code or environment variables.", hearts: 5,
  lesson: [
    { pic: pic("📋", "→", "📚", "→", "🧪", "→", "🏗️", "→", "▶️"), title: "Install, test, build, start", text: "Most apps follow the same steps. <b>Install</b> libraries (<code>npm install</code>, <code>pip install -r requirements.txt</code>). <b>Test</b> them (<code>npm test</code>). <b>Build</b> them (<code>npm run build</code>). <b>Start</b> them (<code>npm start</code>). DevOps automates all four." },
    { pic: pic("🔧", "≠", "🧩"), title: "Config is not code", text: "The same code runs on your laptop, on staging and in production. Only the <b>settings</b> change: database address, passwords, port. So keep settings <b>outside</b> the code, in <b>environment variables</b>." },
    { pic: pic(tag("PORT=3000"), tag("DB_URL=…", "b")), title: "Environment variables", text: "An env var is a named value given to a program when it starts: <code>PORT=3000 npm start</code>. In code you read it (<code>process.env.PORT</code>). Locally, people keep them in a <code>.env</code> file, which is never committed." },
    { pic: pic("💻", "→", "🎭", "→", "🌍"), title: "Environments", text: "<b>Dev</b> (your laptop) → <b>Staging</b> (a copy of production for final checks) → <b>Production</b> (real users). The same build moves through each one. Only the config changes." },
    { pic: pic("❤️", "→", tag("/health", "d")), title: "Health checks", text: "Good apps have a <code>/health</code> address that answers \"OK\" when the app is fine. Load balancers, Docker and Kubernetes call it to know if the app is alive. Apps should also write logs to the screen (stdout), not to secret files." }
  ],
  recap: ["Install → test → build → start. Automate them all.", "Same code everywhere. Settings come from environment variables.", "Dev → staging → production. Never test on production first.", "Add a /health endpoint. Log to stdout."],
  lab: [
    { t: "Make a tiny Node.js app (you need Node installed):", c: "mkdir catshop-app && cd catshop-app\nnpm init -y\nnpm install express" },
    { t: "Save this as server.js:", c: "const express = require(\"express\");\nconst app = express();\nconst PORT = process.env.PORT || 3000;\napp.get(\"/\", (req, res) => res.send(\"🐱 Welcome to CatShop\"));\napp.get(\"/health\", (req, res) => res.send(\"OK\"));\napp.listen(PORT, () => console.log(\"CatShop on port \" + PORT));" },
    { t: "Run it with different settings, and test it from another terminal:", c: "node server.js\nPORT=4000 node server.js\ncurl localhost:4000/health" },
    { t: "Add a start script to package.json so everyone runs it the same way:", c: "\"scripts\": { \"start\": \"node server.js\", \"test\": \"echo ok\" }" }
  ],
  game: api => rounds(api, [
    next => shellGame(api, {
      title: "you@laptop ~/catshop", prompt: "you@laptop:~/catshop$", intro: "You just cloned CatShop. Let's get it running by hand, step by step.",
      welcome: "CatShop repo: package.json  server.js  tests/  .env.example",
      missions: [
        { task: "Install the app's libraries.", hint: "npm install", accept: ["npm install", "npm i", "npm ci"], out: "added 142 packages in 6s", why: "npm read package.json and downloaded everything. (<code>npm ci</code> is the stricter version used in pipelines.)", tip: "Node apps install with <code>npm</code>." },
        { task: "Run the tests.", hint: "npm test", accept: ["npm test", "npm run test", "npm t"], out: "PASS  tests/cart.test.js\nPASS  tests/health.test.js\nTests: 12 passed, 12 total", why: "All green! Never ship without testing.", tip: "The command is <code>npm test</code>." },
        { task: "Build the app for production.", hint: "npm run build", accept: ["npm run build"], out: "Build complete → dist/ (1.2 MB)", why: "The build makes a small, fast version of the app.", tip: "Scripts are run with <code>npm run NAME</code>." },
        { task: "Start the app on port <b>8080</b> using an environment variable.", hint: "PORT=8080 npm start", accept: [/^PORT=8080 npm (run )?start$/], out: "CatShop listening on port 8080", why: "Same code, new setting. That's config in env vars!", tip: "Put <code>PORT=8080</code> in front of the start command." },
        { task: "Check the health endpoint.", hint: "curl localhost:8080/health", accept: [/^curl (-[iI] )?(http:\/\/)?(localhost|127\.0\.0\.1):8080\/health$/], out: "OK", why: "The app says it's healthy. Robots will check this all day.", tip: "Use <code>curl</code> on /health, port 8080." }
      ], doneSay: "CatShop runs! Now imagine doing that on 50 servers… that's why we automate."
    }, next),
    next => binGame(api, {
      prompt: "Where should each thing live? In the code, or in an environment variable?",
      bins: [{ id: "code", icon: "🧩", label: "In the code" }, { id: "env", icon: "🔧", label: "Env variable" }],
      items: [
        { icon: "🔑", label: "The database password", bin: "env", why: "Secrets come from env vars or a secret manager. Never code.", hint: "It's a secret, and it differs per environment." },
        { icon: "🧮", label: "How to add up the shopping cart total", bin: "code", why: "Business logic is code.", hint: "This is how the app works." },
        { icon: "🗄️", label: "The database address (staging vs production)", bin: "env", why: "It changes per environment, so it's config.", hint: "Different in staging and production!" },
        { icon: "🚪", label: "Which port to listen on", bin: "env", why: "PORT is a classic env var.", hint: "Docker, Heroku and others set it for you." },
        { icon: "🎨", label: "The HTML for the product page", bin: "code", why: "That's part of the app itself.", hint: "Same everywhere." },
        { icon: "💳", label: "The payment API key", bin: "env", why: "A secret key, so it's an env var or secret.", hint: "Secret!" }
      ], doneSay: "Config out, code in. Your app is ready for any environment."
    }, next),
    next => quizRound(api, [
      { q: "What is staging?", options: ["A copy of production for final checks before real users see it", "Your own laptop", "The place real customers shop", "A Git command"], why: "Test in staging so production stays calm." },
      { q: "Why have a /health endpoint?", options: ["So load balancers and Kubernetes can tell if the app is alive", "To show ads", "To make the app faster", "For the users' health"], why: "Robots ping it to decide where to send traffic." }
    ], next)
  ])
},
/* ---------- 10 ---------- */
{
  id: "docker", act: 1, icon: "🐳", color: "#6ec8ff", title: "Container Cargo", topic: "Docker basics",
  part: { icon: "📦", label: "Container" },
  blurb: "Pack CatShop in a box that runs the same everywhere, and drive Docker from the terminal.",
  gameName: "Pack the container, then build, run, inspect and stop it with real Docker commands.", hearts: 5,
  lesson: [
    { pic: pic("💻", "😀", "→", "🖥️", "😱"), title: "\"Works on my machine!\"", text: "CatShop works on Mia's laptop, but breaks on the server: different Node version, missing libraries. Very annoying!" },
    { pic: pic("📦", "=", "🧩", "+", "📚", "+", "⚙️"), title: "Containers are boxes", text: "A <b>container</b> holds your app <b>and everything it needs</b>: runtime, libraries, files. It runs the same on every computer with Docker." },
    { pic: pic("📜", "→", "🧊", "→", "🏃"), title: "Dockerfile → image → container", text: "A <b>Dockerfile</b> is the recipe. <code>docker build</code> makes an <b>image</b> (a frozen box). <code>docker run</code> starts a <b>container</b> (a running box). One image can start many containers." },
    { pic: pic("🖥️", "🐳", "🐳", "🐳"), title: "Lighter than a VM", text: "A virtual machine (VM) includes a whole operating system. Containers <b>share</b> the host's kernel, so they're small and start in seconds." },
    { pic: pic(tag("-p 8080:3000"), "→", "🚪"), title: "Ports & names", text: "A container is sealed. <code>-p 8080:3000</code> connects port 8080 on your computer to port 3000 inside the box. <code>-d</code> runs it in the background. <code>--name</code> gives it a friendly name." }
  ],
  recap: ["Container = app + everything it needs. Same everywhere.", "Dockerfile → docker build → image → docker run → container.", "docker ps, logs, exec, stop, rm are your everyday commands.", "-p HOST:CONTAINER publishes a port. -d runs in the background."],
  lab: [
    { t: "Run your first container (nginx), then open http://localhost:8080:", c: "docker run -d -p 8080:80 --name web nginx\ndocker ps\ndocker logs web" },
    { t: "Look inside the running box, then clean up:", c: "docker exec -it web sh\n# type exit to leave\ndocker stop web && docker rm web" },
    { t: "Containerize your Hello App (from the “Hello, App” level). Save as Dockerfile:", c: "FROM node:20-slim\nWORKDIR /app\nCOPY package*.json ./\nRUN npm ci --omit=dev\nCOPY . .\nEXPOSE 3000\nCMD [\"node\", \"server.js\"]" },
    { t: "Build and run it:", c: "docker build -t catshop:1.0 .\ndocker run -d -p 3000:3000 --name shop catshop:1.0\ncurl localhost:3000/health" }
  ],
  game: api => rounds(api, [
    next => binGame(api, {
      prompt: "You're packing CatShop's container. Should each thing go in the box?",
      bins: [{ id: "in", icon: "📦", label: "Pack it" }, { id: "out", icon: "🚫", label: "Leave it out" }],
      items: [
        { icon: "🧩", label: "CatShop's app code", bin: "in", why: "The app is the whole point!", hint: "No code = no app." },
        { icon: "📚", label: "Libraries the app needs", bin: "in", why: "Without them the app can't run.", hint: "The app needs these." },
        { icon: "🟩", label: "The Node.js runtime", bin: "in", why: "Same Node version everywhere. No more surprises.", hint: "Remember the wrong-version problem?" },
        { icon: "🧠", label: "A full operating system kernel", bin: "out", why: "Containers share the host's kernel. That's why they're light!", hint: "Containers share the kernel." },
        { icon: "🔑", label: "The production database password", bin: "out", why: "Never bake secrets into images. Pass them in as env vars when the container starts.", hint: "Anyone with the image could read it." },
        { icon: "🎞️", label: "5 GB of test videos", bin: "out", why: "Big images are slow to push and pull.", hint: "Small boxes ship fast." }
      ], doneSay: "Perfectly packed!"
    }, next),
    next => shellGame(api, {
      title: "you@laptop ~/catshop", prompt: "you@laptop:~/catshop$", intro: "Now drive Docker yourself! The Dockerfile is already written.",
      welcome: "Docker version 27.1.1 · Dockerfile found in ~/catshop",
      missions: [
        { task: "Build an image named <b>catshop</b> with tag <b>1.0</b> from this folder.", hint: "docker build -t catshop:1.0 .", accept: [/^docker (image )?build -t catshop:1\.0 \.$/], out: "[+] Building 21.4s (10/10) FINISHED\n => naming to docker.io/library/catshop:1.0", why: "Image built! The <code>.</code> at the end means \"use this folder\".", tip: "<code>docker build -t NAME:TAG .</code> (don't forget the dot!)" },
        { task: "List your images.", hint: "docker images", accept: ["docker images", "docker image ls", "docker image list"], out: "REPOSITORY   TAG   IMAGE ID       SIZE\ncatshop      1.0   3f2a9c1d8e7b   182MB", why: "There's your frozen box: catshop:1.0.", tip: "Try <code>docker images</code>." },
        { task: "Run it in the background, named <b>shop</b>, with port 8080 → 3000.", hint: "docker run -d -p 8080:3000 --name shop catshop:1.0", accept: [/^docker run (?=.*-d)(?=.*-p 8080:3000)(?=.*--name shop).*catshop:1\.0$/], out: "e4c1b2a7f9d0c3e8a1b2c3d4e5f6a7b8c9d0e1f2", why: "The container is running. Visit localhost:8080!", tip: "You need <code>-d</code>, <code>-p 8080:3000</code>, <code>--name shop</code>, then the image." },
        { task: "List running containers.", hint: "docker ps", accept: ["docker ps", "docker container ls", "docker ps -a"], out: "CONTAINER ID  IMAGE        STATUS        PORTS                   NAMES\ne4c1b2a7f9d0  catshop:1.0  Up 8 seconds  0.0.0.0:8080->3000/tcp  shop", why: "Up and running, with port 8080 connected.", tip: "<code>ps</code> = processes. Same for containers." },
        { task: "Read the logs of <b>shop</b>.", hint: "docker logs shop", accept: [/^docker (container )?logs (-f )?shop$/], out: "CatShop listening on port 3000\nGET /health 200 2ms", why: "Logs are your best friend when things break. <code>-f</code> follows them live.", tip: "<code>docker logs NAME</code>" },
        { task: "Open a shell <b>inside</b> the shop container.", hint: "docker exec -it shop sh", accept: [/^docker exec -it shop (sh|bash|\/bin\/sh|\/bin\/bash)$/], out: "/app # (you're inside the box! type exit to leave)", why: "You're inside the container. Great for debugging.", tip: "<code>docker exec -it NAME sh</code>" },
        { task: "Stop the shop container.", hint: "docker stop shop", accept: [/^docker (container )?stop shop$/], out: "shop", why: "Stopped. <code>docker rm shop</code> would delete it completely.", tip: "<code>docker stop NAME</code>" }
      ], doneSay: "You build, run, inspect and stop containers like a pro! 🐳"
    }, next),
    next => quizRound(api, [
      { q: "What's the difference between an image and a container?", options: ["Image = frozen box. Container = a running copy of it", "They are the same", "A container is a picture", "Images run, containers sleep"], why: "One image → many containers." },
      { q: "What does  -p 8080:3000  mean?", options: ["Port 8080 on your computer goes to port 3000 inside the container", "Use 8080 MB of memory", "Run 3000 copies", "Wait 8080 seconds"], why: "HOST:CONTAINER." }
    ], next)
  ])
},
/* ---------- 11 ---------- */
{
  id: "image", act: 1, icon: "🏷️", color: "#9ad7ff", title: "Image Lab", topic: "Good Dockerfiles, caching, tags & registries",
  part: { icon: "🏷️", label: "Image in a registry" },
  blurb: "Write small, safe, fast Dockerfiles and push images to a registry.",
  gameName: "Write a multi-stage Dockerfile, catch a bad one, and learn how to tag and push.", hearts: 5,
  lesson: [
    { pic: pic("🥞", "🥞", "🥞"), title: "Layers & cache", text: "Each Dockerfile line makes a <b>layer</b>. Docker reuses (caches) layers that didn't change. So copy <code>package.json</code> and install libraries <b>before</b> copying the rest of the code. Then code changes don't re-download everything." },
    { pic: pic("🏗️", "→", "📦"), title: "Multi-stage builds", text: "Use one big image with all the build tools to <b>build</b> the app, then copy only the result into a small clean image. Smaller images are faster and safer." },
    { pic: pic("🙈", "📄"), title: ".dockerignore", text: "Like .gitignore, but for Docker. Keep <code>node_modules</code>, <code>.git</code> and <code>.env</code> out of the image." },
    { pic: pic(tag("catshop:1.4.3"), "≠", tag("catshop:latest", "c")), title: "Tags", text: "Images get <b>tags</b>, like <code>catshop:1.4.3</code> or the Git commit ID. Avoid <code>:latest</code> in production: you can't tell what's running or roll back cleanly." },
    { pic: pic("🧊", "→", "🏬", "→", "🖥️"), title: "Registries", text: "A <b>registry</b> stores images: Docker Hub, GitHub Container Registry (ghcr.io), AWS ECR, Google Artifact Registry. <code>docker push</code> uploads an image. Servers <code>docker pull</code> it." }
  ],
  recap: ["Copy package files and install BEFORE copying code (cache!).", "Multi-stage builds = small, clean final images.", "Use .dockerignore. Run as a normal user, not root.", "Tag with versions, not :latest. docker push to a registry."],
  lab: [
    { t: "A production-grade multi-stage Dockerfile for a Node app:", c: "FROM node:20 AS build\nWORKDIR /app\nCOPY package*.json ./\nRUN npm ci\nCOPY . .\nRUN npm run build\n\nFROM node:20-slim\nWORKDIR /app\nENV NODE_ENV=production\nCOPY package*.json ./\nRUN npm ci --omit=dev\nCOPY --from=build /app/dist ./dist\nUSER node\nEXPOSE 3000\nCMD [\"node\", \"dist/server.js\"]" },
    { t: "Add a .dockerignore:", c: "node_modules\n.git\n.env\n*.log" },
    { t: "Push to GitHub Container Registry (make a token with write:packages first):", c: "echo $GITHUB_TOKEN | docker login ghcr.io -u YOUR_USER --password-stdin\ndocker tag catshop:1.0 ghcr.io/YOUR_USER/catshop:1.0\ndocker push ghcr.io/YOUR_USER/catshop:1.0" },
    { t: "Check your image size, and scan it for known security holes:", c: "docker images catshop\ndocker scout quickview catshop:1.0   # or: trivy image catshop:1.0" }
  ],
  game: api => rounds(api, [
    next => fillGame(api, {
      file: "Dockerfile", prompt: "Write CatShop's production Dockerfile: stage 1 builds, stage 2 is small and safe.",
      code: "# ---- stage 1: build ----\n⟦0⟧ node:20 AS build\nWORKDIR /app\nCOPY ⟦1⟧ ./\nRUN npm ci\nCOPY . .\nRUN npm run build\n\n# ---- stage 2: run ----\nFROM ⟦2⟧\nWORKDIR /app\nCOPY package*.json ./\nRUN npm ci --omit=dev\nCOPY ⟦3⟧ /app/dist ./dist\nUSER ⟦4⟧\nEXPOSE 3000\nCMD [\"node\", \"dist/server.js\"]",
      blanks: [
        { options: ["FROM", "START", "IMAGE", "USE"], why: "Every stage starts with FROM a base image.", hint: "How does every Dockerfile begin?" },
        { options: ["package*.json", ". .", "node_modules", ".env"], why: "Copy only the library list first, so the npm ci layer is cached.", hint: "Copy the small list of libraries first, for caching." },
        { options: ["node:20-slim", "node:20 AS build", "ubuntu:latest", "scratch-everything"], why: "A slim base image = smaller and fewer security holes.", hint: "We want a SMALL image for running." },
        { options: ["--from=build", "--from=internet", "--all", "../"], why: "Copy the built files from stage 1.", hint: "Copy from the build stage." },
        { options: ["node", "root", "admin", "everyone"], why: "Don't run as root! The node image has a normal user called node.", hint: "Not the boss user." }
      ], doneSay: "A small, fast, cache-friendly, non-root image. Chef's kiss! 👌"
    }, next),
    next => secretHunt(api, [
      { name: "Dockerfile (written in a hurry)", lines: [
        { code: "FROM node:latest", bad: true, why: "':latest' can change any day. Pin a version like node:20-slim." },
        { code: "WORKDIR /app" },
        { code: "COPY . .", bad: true, why: "Copying everything BEFORE installing means every code change re-installs all libraries (no cache). Copy package*.json first." },
        { code: "RUN npm install" },
        { code: "ENV STRIPE_KEY=sk_live_9xYz", bad: true, why: "A secret baked into the image! Pass it at runtime instead." },
        { code: "EXPOSE 3000" },
        { code: "CMD [\"npm\", \"start\"]" }
      ] }
    ], next, "Dockerfile mistake"),
    next => quizRound(api, [
      { q: "Which tag is best for a production deploy?", options: ["catshop:1.4.3 (or the git commit ID)", "catshop:latest", "catshop:new", "no tag at all"], why: "Exact tags tell you what's running and make rollback easy." },
      { q: "How do you upload an image so servers can download it?", options: ["docker push to a registry", "Email the image", "git commit the image", "docker run it twice"], mono: false, why: "Push to a registry. Servers pull from it." }
    ], next)
  ])
},
/* ---------- 12 ---------- */
{
  id: "compose", act: 1, icon: "🎼", color: "#b7f0d8", title: "Compose Orchestra", topic: "Docker Compose: multi-container apps, volumes, networks",
  part: { icon: "🎼", label: "App + database" },
  blurb: "Run CatShop and its database together with one file and one command.",
  gameName: "Write a compose.yml, then run the whole stack from the terminal.", hearts: 5,
  lesson: [
    { pic: pic("🐱", "+", "🗄️", "+", "⚡"), title: "Apps have friends", text: "CatShop needs a <b>web</b> app, a <b>PostgreSQL</b> database and maybe a <b>Redis</b> cache. Starting each with a long <code>docker run</code> is painful." },
    { pic: pic("📄", "→", "🐳", "🐳", "🐳"), title: "Docker Compose", text: "<b>Compose</b> describes all the containers in one file: <code>compose.yml</code>. Then <code>docker compose up -d</code> starts everything, and <code>docker compose down</code> stops it." },
    { pic: pic("🐳", "↔", "🗄️"), title: "Networks", text: "Compose puts the services on one private network. They find each other by <b>service name</b>: the web app connects to the host <code>db</code>, not an IP address." },
    { pic: pic("🗄️", "→", "💾"), title: "Volumes keep data", text: "When a container is deleted, its files are gone! A <b>volume</b> is storage that lives outside the container. Always put database data in a volume." }
  ],
  recap: ["compose.yml lists services, ports, env vars and volumes.", "Services reach each other by name (host: db).", "Volumes keep data when containers are replaced.", "docker compose up -d / ps / logs / down."],
  lab: [
    { t: "Save this as compose.yml next to your Dockerfile:", c: "services:\n  web:\n    build: .\n    ports:\n      - \"3000:3000\"\n    environment:\n      DATABASE_URL: postgres://cat:meow@db:5432/catshop\n    depends_on:\n      - db\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_USER: cat\n      POSTGRES_PASSWORD: meow\n      POSTGRES_DB: catshop\n    volumes:\n      - dbdata:/var/lib/postgresql/data\nvolumes:\n  dbdata:" },
    { t: "Start the whole stack, look at it, and read logs:", c: "docker compose up -d --build\ndocker compose ps\ndocker compose logs -f web" },
    { t: "Talk to the database inside its container:", c: "docker compose exec db psql -U cat catshop" },
    { t: "Stop everything. Your data survives in the volume (add -v to delete it too):", c: "docker compose down" },
    { t: "On a real server, keep real passwords in a .env file next to compose.yml (not in Git) and write ${DB_PASSWORD} in the file." }
  ],
  game: api => rounds(api, [
    next => fillGame(api, {
      file: "compose.yml", prompt: "Write CatShop's compose file: a web service and a Postgres database that keeps its data.",
      code: "services:\n  web:\n    ⟦0⟧: ghcr.io/catshop/web:1.4.3\n    ports:\n      - \"⟦1⟧\"\n    environment:\n      DATABASE_URL: postgres://cat:meow@⟦2⟧:5432/catshop\n    depends_on:\n      - db\n\n  db:\n    image: ⟦3⟧\n    environment:\n      POSTGRES_PASSWORD: meow\n    ⟦4⟧:\n      - dbdata:/var/lib/postgresql/data\n\nvolumes:\n  dbdata:",
      blanks: [
        { options: ["image", "picture", "from", "docker"], why: "image: tells Compose which image to run.", hint: "Which image should this service use?" },
        { options: ["80:3000", "3000", "localhost", "5432:80"], why: "Host port 80 → app port 3000 inside the container.", hint: "HOST:CONTAINER. The app listens on 3000." },
        { options: ["db", "localhost", "192.168.1.1", "postgres.com"], why: "Services find each other by name on the Compose network.", hint: "Use the database's service name." },
        { options: ["postgres:16", "catshop:latest", "nginx", "node:20"], why: "The official PostgreSQL image, version 16.", hint: "Which database are we using?" },
        { options: ["volumes", "ports", "backup", "disk"], why: "A volume keeps the data safe when the container is replaced.", hint: "Database data must survive restarts." }
      ], doneSay: "Two services, one network, data that survives. Beautiful! 🎶"
    }, next),
    next => shellGame(api, {
      title: "deploy@catshop-server ~/catshop", prompt: "deploy@catshop-server:~/catshop$", intro: "Now run the stack on the server!",
      welcome: "compose.yml found.",
      missions: [
        { task: "Start every service in the background.", hint: "docker compose up -d", accept: [/^docker[ -]compose up -d( --build)?$/], out: "✔ Network catshop_default  Created\n✔ Volume catshop_dbdata     Created\n✔ Container catshop-db-1    Started\n✔ Container catshop-web-1   Started", why: "Network, volume and both containers, all from one command!", tip: "<code>docker compose up</code> plus run-in-background." },
        { task: "Check the status of the services.", hint: "docker compose ps", accept: [/^docker[ -]compose ps$/], out: "NAME             SERVICE  STATUS        PORTS\ncatshop-db-1     db       Up 12s        5432/tcp\ncatshop-web-1    web      Up 11s        0.0.0.0:80->3000/tcp", why: "Both are Up.", tip: "Like docker ps, but for Compose." },
        { task: "Follow the logs of the <b>web</b> service.", hint: "docker compose logs -f web", accept: [/^docker[ -]compose logs( -f)? web$/], out: "web-1  | Connected to database at db:5432 ✔\nweb-1  | CatShop listening on 3000", why: "It found the database by its name: db.", tip: "<code>docker compose logs</code> and the service name." },
        { task: "Pull the newer images after a release.", hint: "docker compose pull", accept: [/^docker[ -]compose pull$/], out: "✔ web Pulled\n✔ db Pulled", why: "Then <code>docker compose up -d</code> again replaces only what changed. That's a deploy!", tip: "Download new images: <code>pull</code>." },
        { task: "Stop and remove everything (but keep the data).", hint: "docker compose down", accept: [/^docker[ -]compose down$/], out: "✔ Container catshop-web-1  Removed\n✔ Container catshop-db-1   Removed\n✔ Network catshop_default  Removed", why: "Containers gone, but the dbdata volume is still there. Orders are safe!", tip: "The opposite of up." }
      ], doneSay: "You can run a whole multi-container app. Many real companies deploy just like this!"
    }, next),
    next => quizRound(api, [
      { q: "You recreate the db container and all orders are gone! What was missing?", options: ["A volume for the database data", "A bigger CPU", "A Git branch", "More ports"], why: "No volume = data dies with the container." },
      { q: "Inside Compose, how does web reach the database?", options: ["By the service name: db", "By your home Wi-Fi IP", "It can't", "Through GitHub"], why: "Compose gives each service a DNS name." }
    ], next)
  ])
},
/* ---------- 13 ---------- */
{
  id: "cicd", act: 1, icon: "🏭", color: "#ffa3d4", title: "Pipeline Factory", topic: "CI/CD with GitHub Actions",
  part: { icon: "🤖", label: "CI/CD pipeline" },
  blurb: "Build a robot that tests, builds and ships every change automatically.",
  gameName: "Order the pipeline, survive 3 runs, then write a real GitHub Actions workflow.", hearts: 5,
  lesson: [
    { pic: pic("😓", "🔨", "🧪", "📦"), title: "Doing it by hand is slow", text: "Every change must be tested, built into an image, pushed and deployed. By hand, that's slow and easy to mess up." },
    { pic: pic("👩‍💻", "👨‍💻", "→", "🤖", "🧪"), title: "CI = Continuous Integration", text: "Everyone merges small changes <b>often</b>. A robot runs the tests on <b>every</b> push and pull request. Broken code is caught in minutes, not weeks." },
    { pic: pic("✅", "→", "🚀"), title: "CD = Continuous Delivery / Deployment", text: "<b>Continuous Delivery</b>: every passing change is ready to ship with one click. <b>Continuous Deployment</b>: it ships automatically with no click at all." },
    { pic: pic(tag("on: push"), "→", tag("jobs", "b"), "→", tag("steps", "c")), title: "GitHub Actions", text: "Pipelines are YAML files in <code>.github/workflows/</code>. A <b>trigger</b> (<code>on: push</code>) starts <b>jobs</b>. Jobs run on a <b>runner</b> (a fresh computer) and have <b>steps</b>. Steps <code>run:</code> commands or <code>uses:</code> ready-made actions. Other tools: GitLab CI, Jenkins, CircleCI." },
    { pic: pic("🔑", "→", "🔒", "→", "🤖"), title: "Secrets in pipelines", text: "Passwords and tokens go in the repo's <b>Secrets</b> settings, and you use them as <code>secrets.NAME</code>. They're hidden in logs. Never write them in the YAML." }
  ],
  recap: ["CI: test every push. CD: ship every green build.", "Workflow = trigger → jobs → steps, in .github/workflows/*.yml.", "A red step stops the pipeline. Fix, push, run again.", "Secrets go in repo settings, used as secrets.NAME."],
  lab: [
    { t: "In your repo, create .github/workflows/ci.yml:", c: "name: CI\non:\n  push:\n    branches: [main]\n  pull_request:\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - uses: actions/setup-node@v4\n        with:\n          node-version: 20\n      - run: npm ci\n      - run: npm test" },
    { t: "Push it and watch the Actions tab on GitHub turn green. Then break a test on purpose and watch it turn red!", c: "git add .github && git commit -m \"Add CI\" && git push" },
    { t: "Add a job that builds and pushes your image to ghcr.io on every push to main:", c: "  image:\n    needs: test\n    runs-on: ubuntu-latest\n    permissions:\n      packages: write\n    steps:\n      - uses: actions/checkout@v4\n      - uses: docker/login-action@v3\n        with:\n          registry: ghcr.io\n          username: ${{ github.actor }}\n          password: ${{ secrets.GITHUB_TOKEN }}\n      - uses: docker/build-push-action@v6\n        with:\n          push: true\n          tags: ghcr.io/${{ github.repository }}:${{ github.sha }}" },
    { t: "Protect main: in GitHub → Settings → Branches, require pull requests and passing CI before merging." }
  ],
  game: api => rounds(api, [
    next => orderGame(api, {
      prompt: "Build the robot assembly line! What starts the pipeline?",
      items: [
        { icon: "📤", label: "Push code", desc: "Someone pushes to Git." }, { icon: "🧪", label: "Test", desc: "Robot runs all tests." },
        { icon: "🐳", label: "Build image", desc: "docker build." }, { icon: "🛡️", label: "Security scan", desc: "Look for holes and leaked secrets." },
        { icon: "🏬", label: "Push image", desc: "Upload to the registry." }, { icon: "🎭", label: "Deploy to staging", desc: "Practice copy." },
        { icon: "🚀", label: "Deploy to production", desc: "Real users get it!" }
      ], doneSay: "Pipeline built! Let's run it."
    }, next),
    next => pipelineRuns(api, next),
    next => fillGame(api, {
      file: ".github/workflows/ci.yml", prompt: "Write the real workflow! It must run on every push to main, test the code, and log in to the registry with a secret.",
      code: "name: CatShop CI\non:\n  ⟦0⟧:\n    branches: [main]\n\njobs:\n  test-and-build:\n    runs-on: ⟦1⟧\n    steps:\n      - ⟦2⟧: actions/checkout@v4\n      - uses: actions/setup-node@v4\n        with:\n          node-version: 20\n      - run: npm ci\n      - run: ⟦3⟧\n      - run: docker build -t ghcr.io/catshop/web:${{ github.sha }} .\n      - run: echo \"${{ ⟦4⟧ }}\" | docker login ghcr.io -u catshop --password-stdin\n      - run: docker push ghcr.io/catshop/web:${{ github.sha }}",
      blanks: [
        { options: ["push", "click", "sometimes", "deploy"], why: "on: push starts the workflow every time someone pushes.", hint: "What event should start it?" },
        { options: ["ubuntu-latest", "my-laptop", "windows-98", "github.com"], why: "GitHub gives you a fresh Ubuntu runner for each job.", hint: "Which runner computer?" },
        { options: ["uses", "run", "needs", "with"], why: "uses: runs a ready-made action. checkout downloads your code.", hint: "Ready-made actions are called with this word." },
        { options: ["npm test", "npm start", "rm -rf /", "echo skip"], why: "Test before building. A failing test stops everything.", hint: "What protects users from bugs?" },
        { options: ["secrets.REGISTRY_TOKEN", "\"my-password-123\"", "env.PASSWORD_IN_CODE", "github.password"], why: "Secrets come from repo settings and are hidden in logs.", hint: "Never type a password in the file." }
      ], doneSay: "That's a real GitHub Actions workflow. Commit it and the robot works for you forever!"
    }, next)
  ])
},
/* ---------- 14 ---------- */
{
  id: "release", act: 1, icon: "🚦", color: "#ffcf5c", title: "Release Day", topic: "Deployment strategies & rollback",
  part: { icon: "🚦", label: "Safe releases" },
  blurb: "Ship new versions without scaring users: rolling, blue-green, canary, rollback.",
  gameName: "Match strategies, run 2 canary releases, then answer questions.", hearts: 4,
  lesson: [
    { pic: pic("💥", "→", "😱", "😱", "😱"), title: "Big bang = big risk", text: "Replacing everything at once means if the new version is broken, <b>every</b> user sees it. We can do better!" },
    { pic: pic("🟦", "🟦", "🟦", "→", "🟩", "🟦", "🟦", "→", "🟩", "🟩", "🟩"), title: "Rolling update", text: "Replace servers <b>one at a time</b>. There's always something running. This is Kubernetes' default." },
    { pic: pic("🔵", "↔", "🟢"), title: "Blue-green", text: "Run the old version (<b>blue</b>) and the new one (<b>green</b>) side by side. Test green, then switch all traffic in one go. Problem? Switch back instantly." },
    { pic: pic("🗄️", "→", "➕", "→", "🔁", "→", "➖"), title: "Changing the database safely", text: "Old and new code run side by side during a deploy, so database changes must work with <b>both</b>. Add the new column first, then ship code that uses it, then remove the old one later. Back up before every <b>migration</b>." },
    { pic: pic("🐤", "→", "5%", "→", "50%", "→", "100%"), title: "Canary", text: "Send a <b>small slice</b> of users to the new version first, like a canary in a coal mine. If metrics look good, send more. If errors rise, roll back. Only a few users were affected." },
    { pic: pic("⏪", "🚩"), title: "Rollback & feature flags", text: "Always be able to go back to the last good version, fast. <b>Feature flags</b> let you ship code turned \"off\" and switch it on later, without a deploy." }
  ],
  recap: ["Rolling: replace instances one by one.", "Blue-green: two full copies, flip traffic, flip back if needed.", "Canary: small % first, watch metrics, then grow or roll back.", "Always have a fast rollback. Feature flags separate deploy from release.", "Database changes must work with old and new code: add first, remove later, back up before migrations."],
  lab: [
    { t: "Simple rollback with Compose: deploy by version tag, and go back by changing the tag:", c: "# .env on the server\nTAG=1.4.3\n# compose.yml uses: image: ghcr.io/you/catshop:${TAG}\ndocker compose pull && docker compose up -d\n# roll back:\nsed -i 's/TAG=1.4.3/TAG=1.4.2/' .env && docker compose up -d" },
    { t: "On Kubernetes (“Pod Patrol”), rolling updates and rollbacks are built in:", c: "kubectl set image deployment/catshop web=ghcr.io/you/catshop:1.4.3\nkubectl rollout status deployment/catshop\nkubectl rollout undo deployment/catshop" },
    { t: "Write down a release checklist: tests green → staging checked → deploy → watch metrics for 15 minutes → ready to roll back." }
  ],
  game: api => rounds(api, [
    next => binGame(api, {
      prompt: "Which deployment strategy is being described?",
      bins: [{ id: "roll", icon: "🔄", label: "Rolling" }, { id: "bg", icon: "🔵🟢", label: "Blue-green" }, { id: "can", icon: "🐤", label: "Canary" }, { id: "flag", icon: "🚩", label: "Feature flag" }],
      items: [
        { icon: "🖥️", label: "Replace 10 servers one by one, so the site never goes down", bin: "roll", why: "Rolling update!", hint: "One at a time…" },
        { icon: "🔀", label: "Two full copies of production. Flip all traffic to the new one at once", bin: "bg", why: "Blue-green. The flip back is instant too.", hint: "Two colours." },
        { icon: "📊", label: "Send 5% of users to the new version and watch the errors", bin: "can", why: "Canary!", hint: "A small slice first." },
        { icon: "🎁", label: "The new wishlist code is deployed but hidden until marketing says go", bin: "flag", why: "A feature flag turns it on later without deploying again.", hint: "Deployed, but switched off." }
      ], doneSay: "You know your release strategies!"
    }, next),
    next => canaryGame(api, next),
    next => quizRound(api, [
      { q: "A new release causes errors. What's the FIRST thing to do?", options: ["Roll back to the last good version", "Debug it live while users suffer", "Add more servers", "Delete the logs"], why: "Stop the pain first. Investigate later." },
      { q: "Why deploy small changes often?", options: ["Smaller changes are easier to check and roll back", "It uses less electricity", "Users like surprises", "Git requires it"], why: "Small batch = small risk." }
    ], next)
  ])
}
);
