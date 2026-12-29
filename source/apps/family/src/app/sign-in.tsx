import { SignIn } from '@sambhal/app-core';

export default function FamilySignIn() {
  return <SignIn logo={require('../../assets/logo.png')} heading="Stay close to home" defaultCode="+"
    intro="Sign in with the mobile number your family registered with Sambhal." />;
}
