import { ErrorScreen } from '../components/common/StateMessage';

export const LandingPage = () => {
  return (
    <div className="min-h-screen bg-[#FAF8F5]">
      <ErrorScreen
        isInvalidTable
        message="Invalid or inactive table. Please contact restaurant staff."
      />
    </div>
  );
};
