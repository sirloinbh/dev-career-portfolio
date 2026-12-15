import { createUseUser } from '@sirloinbh/auth-client';
import { useEffect, useState } from 'react';

// #452: whether the visitor at `/` has a session, so a signed-out visitor sees the public Home page instead of being
// sent to the sign-in. The managed sign-in.tsx keeps its own check for the gate.
export const useVisitor = createUseUser({ useState, useEffect });
