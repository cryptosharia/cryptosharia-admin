#!/bin/sh
# Read-only checks before release. Run on the MacBook from the cryptosharia-admin clone.
# Prints no secrets and changes nothing on the VPS.
set -u
HOST=deploy@177.202.249.19
PROJECT=/home/deploy/apps/cryptosharia-production-candidate
SNAPSHOT=/home/deploy/apps/cryptosharia-vps-sources/admin-5c414e2

echo "== containers and image IDs"
ssh $HOST 'docker ps --format "{{.Names}}|{{.Image}}|{{.Status}}"; docker ps -q | xargs docker inspect --format "{{.Name}} {{.Image}} mem={{.HostConfig.Memory}}"'
echo "== rollback image"
ssh $HOST 'docker image inspect cryptosharia-admin:prod-5c414e2 --format "{{.Id}}"'
echo "== compose services"
ssh $HOST "cd $PROJECT && docker compose config --services"
echo "== BODY_SIZE_LIMIT in running containers (only this variable is read)"
ssh $HOST 'for c in $(docker ps --format "{{.Names}}" | grep -i admin); do echo "$c: $(docker exec $c printenv BODY_SIZE_LIMIT || echo UNSET)"; done'
echo "== proxy body limits"
ssh $HOST 'for c in $(docker ps --format "{{.Names}}" | grep -iE "edge|nginx|proxy|npm"); do echo "-- $c"; docker exec $c sh -c "nginx -T 2>/dev/null | grep -n client_max_body_size"; done'
echo "== source snapshot vs 5c414e2 (no output below = identical)"
T=$(mktemp -d)
mkdir "$T/git" "$T/vps"
git archive 5c414e2 | tar -x -C "$T/git"
ssh $HOST "tar -C $SNAPSHOT --exclude=node_modules --exclude=build --exclude=.svelte-kit --exclude='.env*' -cf - ." | tar -x -C "$T/vps"
diff -rq "$T/git" "$T/vps"
echo "(temporary copies: $T)"
