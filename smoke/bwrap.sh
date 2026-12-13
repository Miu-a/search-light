#!/bin/sh
while [ $# -gt 0 ]; do
  if [ "$1" = --seccomp ]; then
    shift 2
    exec "$@"
  fi
  shift
done
echo "bwrap stand-in: no --seccomp in arguments" >&2
exit 1
